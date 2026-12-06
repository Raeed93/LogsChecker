import { generateObject } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { env } from '$env/dynamic/private';
import playbook from '$lib/data/playbook.json';
import {
  LlmTriageOutputSchema,
  type ContextFlags,
  type Playcard,
  type Severity
} from '$lib/schemas/triage';

const SEVERITY_ORDER: Record<Severity, number> = {
  'SEV-1': 1,
  'SEV-2': 2,
  'SEV-3': 3,
  'SEV-4': 4
};

const SEVERITY_COLOR_MAP: Record<Severity, Playcard['color']> = {
  'SEV-1': 'red',
  'SEV-2': 'orange',
  'SEV-3': 'yellow',
  'SEV-4': 'blue'
};

const google = createGoogleGenerativeAI({
  apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY
});

function buildInstructions(): string {
  return `You are a Tier 1/2 Security Operations Center (SOC) triage analyst.
Evaluate the provided log entries strictly against the official Security Triage Playbook below.

RULES:
1. Group log lines that belong to the SAME incident (same actor IP, user, or attack chain) into one playcard.
2. Create SEPARATE playcards when the batch contains distinct, unrelated security issues.
3. Apply automatic "+1 severity" modifiers whenever the logs OR analyst context flags indicate privileged/VIP users, crown-jewel/production assets, multi-entity spread, off-hours changes without a ticket, or defense evasion.
4. Keep "shortRead" to 1-2 plain-English sentences.
5. Keep "warningSigns" in plain language without raw jargon.
6. Copy "evidenceExcerpts" VERBATIM from the provided log lines (max 5 lines per card). Never invent log lines.
7. If critical context is missing (e.g., unknown whether a change ticket exists), populate "missingContextNote" instead of guessing.
8. If all analyzed activity is benign or blocked noise with no impact, return a single SEV-4 playcard.

OFFICIAL PLAYBOOK (JSON):
${JSON.stringify(playbook, null, 2)}`;
}

function validateAndNormalizePlaycards(
  cards: Playcard[],
  cleanedLines: string[]
): Playcard[] {
  const validScenarioIds = new Set(playbook.scenarios.map((s) => s.id));

  const normalized = cards.map((card) => {
    // 1. Enforce exact severity -> color & SLA target consistency
    const expectedColor = SEVERITY_COLOR_MAP[card.severity];
    const playbookMeta = playbook.severityLevels[card.severity];

    // 2. Verify evidence excerpts actually exist in the cleaned input (prevent hallucinated log lines)
    const verifiedEvidence = card.evidenceExcerpts.filter((excerpt) =>
      cleanedLines.some(
        (line) =>
          line.includes(excerpt.trim()) || excerpt.trim().includes(line)
      )
    );

    return {
      ...card,
      color: expectedColor,
      scenarioId: validScenarioIds.has(card.scenarioId)
        ? card.scenarioId
        : 'benign_or_recon_noise',
      escalationTarget: card.escalationTarget || playbookMeta.target,
      evidenceExcerpts:
        verifiedEvidence.length > 0
          ? verifiedEvidence.slice(0, 5)
          : cleanedLines.slice(0, 2) // Fallback to first input lines if model paraphrased
    };
  });

  // 3. Deterministic sort: SEV-1 (Red) first -> SEV-4 (Blue) last
  return normalized.sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  );
}

export async function runTriageEngine(
  cleanedLines: string[],
  contextFlags: ContextFlags
): Promise<{ playcards: Playcard[]; highestSeverity: Severity }> {
  // Fast path: if all lines were out-of-scope health telemetry, don't waste an LLM call
  if (cleanedLines.length === 0) {
    const emptyCard: Playcard = {
      severity: 'SEV-4',
      color: 'blue',
      scenarioId: 'benign_or_recon_noise',
      title: 'No Security-Relevant Log Entries Found',
      modifiersApplied: [],
      shortRead:
        'All submitted lines were either older than the 24-hour window or out-of-scope system health telemetry.',
      warningSigns: ['No security indicators present in the remaining batch.'],
      nextSteps: [
        'Verify you pasted the intended security log source (auth, firewall, WAF, or EDR).',
        'No escalation required.'
      ],
      escalationTarget: playbook.severityLevels['SEV-4'].target,
      missingContextNote: null,
      evidenceExcerpts: ['(No security-relevant lines remained after filtering)'],
      affectedEntities: { users: [], ips: [], hosts: [] }
    };

    return { playcards: [emptyCard], highestSeverity: 'SEV-4' };
  }

  const prompt = `ANALYST CONTEXT FLAGS:
- Production / Crown-Jewel Asset: ${contextFlags.productionAsset}
- Privileged / VIP User Involved: ${contextFlags.privilegedOrVipUser}
- Active Approved Maintenance Window: ${contextFlags.activeMaintenanceWindow}

CLEANED LOG ENTRIES (${cleanedLines.length} lines):
${cleanedLines.join('\n')}`;

  let lastError: unknown;

  // Execute with 1 retry on schema or provider failure
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { object } = await generateObject({
        model: google('gemini-3.5-flash-lite'),
        system: buildInstructions(),
        prompt,
        schema: LlmTriageOutputSchema
      });

      const validatedCards = validateAndNormalizePlaycards(
        object.playcards,
        cleanedLines
      );

      return {
        playcards: validatedCards,
        highestSeverity: validatedCards[0].severity
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    `Triage engine failed after retry: ${lastError instanceof Error ? lastError.message : 'Unknown error'}`
  );
}

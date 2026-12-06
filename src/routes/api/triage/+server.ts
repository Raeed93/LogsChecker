import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { TriageRequestSchema, SeverityEnum } from '$lib/schemas/triage';
import { preprocessLogs } from '$lib/server/triage/preprocessor';
import { runTriageEngine } from '$lib/server/triage/engine';
import { db } from '$lib/server/db';
import { triageRuns, playcards } from '$lib/server/db/schema';
import { and, desc, eq } from 'drizzle-orm';

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) throw error(401, 'Authentication required.');

  const body = await request.json().catch(() => null);
  const parsed = TriageRequestSchema.safeParse(body);

  if (!parsed.success) {
    return json(
      { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const { rawLogs, contextFlags } = parsed.data;

  // 1. Deterministic pre-processing
  const preprocessed = preprocessLogs(rawLogs);

  // 2. LLM evaluation + post-generation validation
  const { playcards: generatedCards, highestSeverity } = await runTriageEngine(
    preprocessed.cleanedLines,
    contextFlags
  );

  // 3. Persist atomically (1:N triage_runs -> playcards)
  const saved = await db.transaction(async (tx) => {
    const [run] = await tx
      .insert(triageRuns)
      .values({
        userId: locals.user!.id,
        highestSeverity,
        totalLinesInput: preprocessed.stats.totalLinesInput,
        linesAnalyzed: preprocessed.stats.linesAnalyzed,
        linesTrimmedTime: preprocessed.stats.linesTrimmedTime,
        linesSkippedScope: preprocessed.stats.linesSkippedScope,
        hasTimestamps: preprocessed.stats.hasTimestamps,
        windowStart: preprocessed.stats.windowStart,
        windowEnd: preprocessed.stats.windowEnd,
        contextFlags
      })
      .returning();

    const insertedCards = await tx
      .insert(playcards)
      .values(
        generatedCards.map((card) => ({
          runId: run.id,
          severity: card.severity,
          color: card.color,
          scenarioId: card.scenarioId,
          title: card.title,
          modifiersApplied: card.modifiersApplied,
          shortRead: card.shortRead,
          warningSigns: card.warningSigns,
          nextSteps: card.nextSteps,
          escalationTarget: card.escalationTarget,
          missingContextNote: card.missingContextNote,
          evidenceExcerpts: card.evidenceExcerpts,
          affectedEntities: card.affectedEntities
        }))
      )
      .returning();

    return { run, playcards: insertedCards };
  });

  return json(
    {
      run: saved.run,
      playcards: saved.playcards,
      notices: preprocessed.notices
    },
    { status: 201 }
  );
};

export const GET: RequestHandler = async ({ url, locals }) => {
  if (!locals.user) throw error(401, 'Authentication required.');

  const severityParam = url.searchParams.get('severity');
  const conditions = [eq(triageRuns.userId, locals.user.id)];

  if (severityParam && SeverityEnum.safeParse(severityParam).success) {
    conditions.push(eq(triageRuns.highestSeverity, severityParam));
  }

  const runs = await db
    .select()
    .from(triageRuns)
    .where(and(...conditions))
    .orderBy(desc(triageRuns.createdAt))
    .limit(50);

  return json({ runs });
};

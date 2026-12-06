import { z } from 'zod';

export const SeverityEnum = z.enum(['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4']);
export const ColorEnum = z.enum(['red', 'orange', 'yellow', 'blue']);

export const ContextFlagsSchema = z.object({
  productionAsset: z.boolean().default(false),
  privilegedOrVipUser: z.boolean().default(false),
  activeMaintenanceWindow: z.boolean().default(false)
});

export const TriageRequestSchema = z.object({
  rawLogs: z
    .string()
    .trim()
    .min(10, 'Please paste at least one valid log entry.')
    .max(100_000, 'Log batch exceeds the 100KB limit for v1.'),
  contextFlags: ContextFlagsSchema.default({
    productionAsset: false,
    privilegedOrVipUser: false,
    activeMaintenanceWindow: false
  })
});

export const AffectedEntitiesSchema = z.object({
  users: z.array(z.string()),
  ips: z.array(z.string()),
  hosts: z.array(z.string())
});

export const PlaycardSchema = z.object({
  severity: SeverityEnum.describe('Final severity after applying playbook rules and +1 modifiers.'),
  color: ColorEnum.describe('red for SEV-1, orange for SEV-2, yellow for SEV-3, blue for SEV-4.'),
  scenarioId: z.string().describe('Matching scenario id from the playbook JSON.'),
  title: z.string().describe('Short descriptive title for this specific issue.'),
  modifiersApplied: z
    .array(z.string())
    .describe('IDs of any automatic +1 severity modifiers applied, or empty array.'),
  shortRead: z
    .string()
    .describe('1-2 plain-English sentences explaining what is happening and whether it succeeded or was blocked.'),
  warningSigns: z
    .array(z.string())
    .min(1)
    .describe('Plain-language red flags translated from the logs without unnecessary jargon.'),
  nextSteps: z
    .array(z.string())
    .min(1)
    .describe('Prioritized immediate verification checks followed by escalation actions.'),
  escalationTarget: z.string().describe('Who to escalate to based on the final severity SLA.'),
  missingContextNote: z
    .string()
    .nullable()
    .describe('If a decision depends on unverified context like a change ticket, state it clearly; otherwise null.'),
  evidenceExcerpts: z
    .array(z.string())
    .min(1)
    .max(5)
    .describe('Up to 5 exact log lines copied verbatim from the provided input that triggered this playcard.'),
  affectedEntities: AffectedEntitiesSchema
});

export const LlmTriageOutputSchema = z.object({
  playcards: z
    .array(PlaycardSchema)
    .min(1)
    .describe('One playcard per distinct security issue found. Return a single SEV-4 card if all activity is benign.')
});

export type Severity = z.infer<typeof SeverityEnum>;
export type ContextFlags = z.infer<typeof ContextFlagsSchema>;
export type Playcard = z.infer<typeof PlaycardSchema>;
export type LlmTriageOutput = z.infer<typeof LlmTriageOutputSchema>;

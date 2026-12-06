import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index
} from 'drizzle-orm/pg-core';
import type { ContextFlags } from '$lib/schemas/triage';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
});

export const triageRuns = pgTable(
  'triage_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    highestSeverity: text('highest_severity').notNull(), // SEV-1 | SEV-2 | SEV-3 | SEV-4
    totalLinesInput: integer('total_lines_input').notNull(),
    linesAnalyzed: integer('lines_analyzed').notNull(),
    linesTrimmedTime: integer('lines_trimmed_time').notNull(),
    linesSkippedScope: integer('lines_skipped_scope').notNull(),
    hasTimestamps: boolean('has_timestamps').notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }),
    windowEnd: timestamp('window_end', { withTimezone: true }),
    contextFlags: jsonb('context_flags').$type<ContextFlags>().notNull()
  },
  (table) => [
    index('idx_triage_runs_user_created').on(table.userId, table.createdAt),
    index('idx_triage_runs_highest_sev').on(table.userId, table.highestSeverity)
  ]
);

export const playcards = pgTable(
  'playcards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => triageRuns.id, { onDelete: 'cascade' }),
    severity: text('severity').notNull(),
    color: text('color').notNull(),
    scenarioId: text('scenario_id').notNull(),
    title: text('title').notNull(),
    modifiersApplied: text('modifiers_applied').array().notNull().default([]),
    shortRead: text('short_read').notNull(),
    warningSigns: text('warning_signs').array().notNull(),
    nextSteps: text('next_steps').array().notNull(),
    escalationTarget: text('escalation_target').notNull(),
    missingContextNote: text('missing_context_note'),
    evidenceExcerpts: text('evidence_excerpts').array().notNull(),
    affectedEntities: jsonb('affected_entities')
      .$type<{ users: string[]; ips: string[]; hosts: string[] }>()
      .notNull()
  },
  (table) => [
    index('idx_playcards_run_id').on(table.runId),
    index('idx_playcards_severity').on(table.severity)
  ]
);

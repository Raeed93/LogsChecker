import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { triageRuns, playcards } from '$lib/server/db/schema';
import { and, eq } from 'drizzle-orm';

export const GET: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) throw error(401, 'Authentication required.');

  const [run] = await db
    .select()
    .from(triageRuns)
    .where(and(eq(triageRuns.id, params.id), eq(triageRuns.userId, locals.user.id)))
    .limit(1);

  if (!run) throw error(404, 'Triage run not found.');

  const cards = await db
    .select()
    .from(playcards)
    .where(eq(playcards.runId, run.id));

  return json({ run, playcards: cards });
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) throw error(401, 'Authentication required.');

  const deleted = await db
    .delete(triageRuns)
    .where(and(eq(triageRuns.id, params.id), eq(triageRuns.userId, locals.user.id)))
    .returning({ id: triageRuns.id });

  if (deleted.length === 0) throw error(404, 'Triage run not found.');

  return json({ deletedId: deleted[0].id });
};

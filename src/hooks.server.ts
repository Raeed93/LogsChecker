import type { Handle } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { dev } from '$app/environment';

export const handle: Handle = async ({ event, resolve }) => {
  const userIdCookie = event.cookies.get('triage_user_id');

  if (userIdCookie) {
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.id, userIdCookie))
      .limit(1);

    event.locals.user = existing ?? null;
  } else if (dev) {
    // Dev-mode convenience: ensure a default local analyst exists
    const devEmail = 'analyst@local.dev';
    let [devUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, devEmail))
      .limit(1);

    if (!devUser) {
      [devUser] = await db
        .insert(users)
        .values({ email: devEmail, name: 'Local Analyst' })
        .returning();
    }

    event.locals.user = devUser;
  } else {
    event.locals.user = null;
  }

  return resolve(event);
};

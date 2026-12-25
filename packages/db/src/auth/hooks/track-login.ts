import * as schema from '@db/schema';

import { Session } from 'better-auth';
import { db } from '@db/drizzle';

/**
 * Records one sign-in per user per day in analytics_login_events, with no organization.
 *
 * These rows feed only the user's own login streak. Org-facing reports read the rows
 * written per organization by the API's org login tracking.
 */
export const trackLoginHook = async (session: Pick<Session, 'userId'>) => {
  if (!session?.userId) return;

  try {
    await db
      .insert(schema.analyticsLoginEvents)
      .values({ userId: session.userId })
      .onConflictDoNothing({
        target: [
          schema.analyticsLoginEvents.userId,
          schema.analyticsLoginEvents.organizationId,
          schema.analyticsLoginEvents.loggedInDate
        ]
      });
  } catch (error) {
    console.error('trackLoginHook error:', error);
  }
};

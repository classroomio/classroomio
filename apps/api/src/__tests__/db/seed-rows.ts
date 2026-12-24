import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

/**
 * Inserts the standard `role` and `submissionstatus` rows, as the seed writes them, unless they exist. A freshly
 * migrated database (CI) has none, and test files run in no fixed order, so every DB test that references them calls
 * this in `beforeAll`.
 */
export async function insertStandardSeedRows(): Promise<void> {
  await db
    .insert(schema.role)
    .values([
      { id: ROLE.ADMIN, type: 'ADMIN' },
      { id: ROLE.TUTOR, type: 'TUTOR' },
      { id: ROLE.STUDENT, type: 'STUDENT' }
    ])
    .onConflictDoNothing();
  await db
    .insert(schema.submissionstatus)
    .values([
      { id: 1, label: 'Submitted' },
      { id: 2, label: 'In Progress' },
      { id: 3, label: 'Graded' }
    ])
    .onConflictDoNothing();
}

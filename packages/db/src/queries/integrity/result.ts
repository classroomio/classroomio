import { db } from '@db/drizzle';

import { getIntegrityCheckBySubmissionId, listIntegrityMatchesByCheck } from './check';
import { listIntegrityDocumentsBySubmission } from './document';

/**
 * The submission's check with its documents and matches, read from one snapshot so a result stored
 * meanwhile never mixes one run's scores with another run's matches. Null when the submission has no check.
 */
export async function getIntegrityCheckResultBySubmissionId(submissionId: string) {
  try {
    return await db.transaction(
      async (tx) => {
        const check = await getIntegrityCheckBySubmissionId(submissionId, tx);
        if (!check) return null;

        const documents = await listIntegrityDocumentsBySubmission(submissionId, tx);
        const matches = await listIntegrityMatchesByCheck(check.id, tx);

        return { check, documents, matches };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' }
    );
  } catch (error) {
    console.error('getIntegrityCheckResultBySubmissionId error:', error);
    throw new Error('Failed to get integrity check result');
  }
}

export type TIntegrityCheckResult = NonNullable<Awaited<ReturnType<typeof getIntegrityCheckResultBySubmissionId>>>;

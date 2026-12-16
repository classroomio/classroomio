import { listIntegrityCheckSummariesBySubmissionIds } from '@cio/db/queries/integrity';
import { countIntegrityFlags } from '@cio/core/services/integrity/flags';

export type TSubmissionOriginalitySummary = {
  status: string;
  similarityPercent: number | null;
  paraphrasePercent: number | null;
  flagCount: number;
  reviewStatus: string;
};

/**
 * The Originality summary of each given submission that has a check, keyed by submission id.
 * `similarityPercent` and `paraphrasePercent` are null unless the check completed.
 */
export async function getOriginalitySummariesBySubmissionId(
  submissionIds: string[]
): Promise<Map<string, TSubmissionOriginalitySummary>> {
  const checks = await listIntegrityCheckSummariesBySubmissionIds(submissionIds);

  return new Map(
    checks.map((check) => {
      const flagCount = countIntegrityFlags(check.flags);
      const isCompleted = check.status === 'completed';
      const similarityPercent = isCompleted ? check.similarityPercent : null;
      const paraphrasePercent = isCompleted ? check.paraphrasePercent : null;

      return [
        check.submissionId,
        { status: check.status, similarityPercent, paraphrasePercent, flagCount, reviewStatus: check.reviewStatus }
      ];
    })
  );
}

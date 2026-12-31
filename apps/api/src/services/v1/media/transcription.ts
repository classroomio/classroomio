import type { TPublicApiTranscribeAssetResponse } from '@cio/utils/validation/public-api';

import { startAssetTranscriptJob } from '@api/services/jobs/media-jobs';
import { assertOrgTeamMember } from '@api/services/v1/shared';

/**
 * Starts a transcription of an uploaded video, or a caption fetch for a YouTube video, the same way the lesson video
 * menu does. An upload uses the account's transcription minutes, again on every call.
 */
export async function transcribePublicApiAssetService(
  orgId: string,
  actorId: string | null,
  assetId: string
): Promise<TPublicApiTranscribeAssetResponse> {
  await assertOrgTeamMember(orgId, actorId);

  const job = await startAssetTranscriptJob({ organizationId: orgId, assetId, triggeredByProfileId: actorId });

  return { jobId: job.id, status: job.status };
}

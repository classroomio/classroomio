import type { TPublicApiTranscriptionResponse, TPublicApiUpdateTranscription } from '@cio/utils/validation/public-api';

import {
  getTranscriptionSummary,
  setTranscriptionEnabled
} from '@cio/core/services/transcription/transcription-minutes';
import { assertOrgAdmin, assertOrgTeamMember } from '../shared';

export async function getPublicApiTranscriptionService(
  orgId: string,
  actorId: string | null
): Promise<TPublicApiTranscriptionResponse> {
  await assertOrgTeamMember(orgId, actorId);

  return getTranscriptionSummary(orgId);
}

export async function updatePublicApiTranscriptionService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiUpdateTranscription
): Promise<TPublicApiTranscriptionResponse> {
  await assertOrgAdmin(orgId, actorId);

  return setTranscriptionEnabled(orgId, payload.enabled);
}

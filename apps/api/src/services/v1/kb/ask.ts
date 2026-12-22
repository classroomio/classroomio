import type { TPublicApiKbAsk } from '@cio/utils/validation/public-api';
import { askKbService } from '@api/services/kb/ask';
import { resolveKbApiActor } from './actor';

/**
 * Answers a question from the pages the key creator can read, as the dashboard's Ask does: the team reads drafts and
 * team spaces, members read published member and public spaces and their own pages. Model usage is recorded against
 * the organization's AI pool as `kb_ask_team`, attributed to the key creator.
 */
export async function askPublicApiKbService(orgId: string, actorId: string | null, payload: TPublicApiKbAsk) {
  const actor = await resolveKbApiActor(orgId, actorId);

  return askKbService(orgId, actor.userId, actor.roleId, payload.question);
}

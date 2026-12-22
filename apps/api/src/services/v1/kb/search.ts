import type { TPublicApiKbSearchQuery } from '@cio/utils/validation/public-api';
import { searchKbPagesForActor } from '@cio/db/queries/kb';
import { kbApiReaderScope, resolveKbApiActor } from './actor';

/**
 * Searches the pages the key creator may read: their own pages, every space page for admins and tutors
 * (drafts included), and published member and public space pages for everyone else.
 */
export async function searchPublicApiKbPagesService(
  orgId: string,
  actorId: string | null,
  query: TPublicApiKbSearchQuery
) {
  const actor = await resolveKbApiActor(orgId, actorId);

  return searchKbPagesForActor({
    organizationId: orgId,
    userId: actor.userId,
    scope: kbApiReaderScope(actor),
    query: query.q,
    spaceId: query.spaceId,
    limit: query.limit
  });
}

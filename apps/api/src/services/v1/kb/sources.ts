import type { TPublicApiKbPageParam, TPublicApiKbSourceParam } from '@cio/utils/validation/public-api';
import {
  detachKbPageService,
  disconnectKbSourceService,
  getKbSourceService,
  listKbSourcesService,
  syncKbSourceNowService
} from '@api/services/kb/sources';
import { resolveKbApiActor, resolveKbApiAdminActor, resolveKbApiTeamActor } from './actor';
import { toPublicKbSource, toPublicKbSourceDetail } from './responses';

/** Notion and Confluence connections with page counts and any run in progress; admins and tutors only. */
export async function listPublicApiKbSourcesService(orgId: string, actorId: string | null) {
  const actor = await resolveKbApiTeamActor(orgId, actorId);
  const { sources } = await listKbSourcesService(orgId, actor.roleId);

  return sources.map(toPublicKbSource);
}

/** One source with its synced containers and recent runs; admins and tutors only. */
export async function getPublicApiKbSourceService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbSourceParam
) {
  const actor = await resolveKbApiTeamActor(orgId, actorId);
  const source = await getKbSourceService(orgId, params.sourceId, actor.roleId);

  return toPublicKbSourceDetail(source);
}

/** Queues a sync of the source now. Admins only, like the dashboard, because it uses the stored credential. */
export async function syncPublicApiKbSourceService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbSourceParam
) {
  const actor = await resolveKbApiAdminActor(orgId, actorId);
  const source = await syncKbSourceNowService(orgId, actor.userId, params.sourceId);

  return toPublicKbSourceDetail(source);
}

/** Removes the connection and its stored credential; every synced page stays and becomes editable. Admins only. */
export async function disconnectPublicApiKbSourceService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbSourceParam
) {
  await resolveKbApiAdminActor(orgId, actorId);

  return disconnectKbSourceService(orgId, params.sourceId);
}

/** Stops syncing one page so it can be edited here; the key creator must be able to edit the page. */
export async function detachPublicApiKbPageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam
) {
  const actor = await resolveKbApiActor(orgId, actorId);

  return detachKbPageService(orgId, actor.userId, actor.roleId, params.pageId);
}

import {
  countKbPagesBySource,
  createKbSpace,
  getNextKbSpaceSortOrder,
  createKbSource,
  detachKbPageSource,
  deleteKbSource,
  findKbSourceByAccount,
  getKbSourceForOrganization,
  getKbSourceWithCredentials,
  listActiveKbSourceRuns,
  listKbSourceContainers,
  listKbSourceContainersForSources,
  listKbSourceRunItems,
  listKbSourceRuns,
  listKbSourcesForOrganization,
  updateKbSource,
  updateKbSourceContainerSelection,
  upsertKbSourceContainers
} from '@cio/db/queries/kb';
import type { TKbSourceProvider } from '@cio/db/types';
import { createKbSourceConnector } from '@cio/core/services/kb-sources/connector';
import {
  createKbSourceOAuthState,
  encryptKbSourceToken,
  readKbSourceOAuthState
} from '@cio/core/services/kb-sources/crypto';
import {
  buildKbSourceAuthorizeUrl,
  exchangeKbSourceCode,
  isKbSourceProviderConfigured
} from '@cio/core/services/kb-sources/oauth';
import { queueKbSourceRun } from '@cio/core/services/kb-sources/runs';
import { nextKbSourceSyncAt } from '@cio/core/services/kb-sources/sync';
import {
  KB_SOURCE_PROVIDERS,
  type TKbSourceImport,
  type TKbSourceOAuthComplete,
  type TKbSourceUpdate
} from '@cio/utils/validation/kb';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertKbPageWriteAccess, isOrgTeamRole } from './access';
import { getReadableKbPage } from './kb';
import { getOrganizationKbSpace } from './spaces';

async function requireSource(organizationId: string, sourceId: string) {
  const source = await getKbSourceForOrganization(organizationId, sourceId);
  if (!source) {
    throw new AppError('Source not found', ErrorCodes.KB_SOURCE_NOT_FOUND, 404);
  }

  return source;
}

function assertKbSourceViewer(roleId: number) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }
}

function assertProviderConfigured(provider: TKbSourceProvider) {
  if (!isKbSourceProviderConfigured(provider)) {
    throw new AppError(`${provider} is not set up on this server`, ErrorCodes.KB_SOURCE_NOT_CONFIGURED, 400);
  }
}

/**
 * Lists the organization's sources with page counts and any import or sync in progress,
 * plus which providers this server can connect.
 */
export async function listKbSourcesService(organizationId: string, roleId: number) {
  assertKbSourceViewer(roleId);
  const sources = await listKbSourcesForOrganization(organizationId);
  const sourceIds = sources.map((source) => source.id);
  const pageCounts = await countKbPagesBySource(sourceIds);
  const activeRuns = await listActiveKbSourceRuns(sourceIds);
  const containers = await listKbSourceContainersForSources(sourceIds);

  const rows = sources.map((source) => {
    const activeRun = activeRuns.find((run) => run.sourceId === source.id) ?? null;
    const syncedContainers = containers.filter((container) => container.sourceId === source.id && container.isSynced);

    return {
      ...source,
      pageCount: pageCounts.get(source.id) ?? 0,
      syncedContainerNames: syncedContainers.map((container) => container.name),
      activeRun: activeRun
        ? {
            id: activeRun.id,
            kind: activeRun.kind,
            status: activeRun.status,
            pagesTotal: activeRun.pagesTotal,
            pagesDone: activeRun.pagesDone
          }
        : null
    };
  });
  const providers = KB_SOURCE_PROVIDERS.map((provider) => ({
    provider,
    configured: isKbSourceProviderConfigured(provider)
  }));

  return { sources: rows, providers };
}

/**
 * One source with what it syncs and its 20 most recent runs, each with the pages that changed.
 */
export async function getKbSourceService(organizationId: string, sourceId: string, roleId?: number) {
  if (roleId !== undefined) assertKbSourceViewer(roleId);
  const source = await requireSource(organizationId, sourceId);
  const containers = await listKbSourceContainers(sourceId);
  const pageCounts = await countKbPagesBySource([sourceId]);
  const runs = await listKbSourceRuns(sourceId);
  const items = await listKbSourceRunItems(runs.map((run) => run.id));
  const activeRun = runs.find((run) => run.status === 'queued' || run.status === 'running') ?? null;

  return {
    ...source,
    pageCount: pageCounts.get(sourceId) ?? 0,
    containers: containers.map((container) => ({
      id: container.id,
      externalId: container.externalId,
      name: container.name,
      externalUrl: container.externalUrl,
      pageCount: container.pageCount,
      isSynced: container.isSynced,
      targetSpaceId: container.targetSpaceId
    })),
    activeRun: activeRun
      ? {
          id: activeRun.id,
          kind: activeRun.kind,
          status: activeRun.status,
          pagesTotal: activeRun.pagesTotal,
          pagesDone: activeRun.pagesDone
        }
      : null,
    runs: runs.map((run) => ({
      id: run.id,
      kind: run.kind,
      trigger: run.trigger,
      status: run.status,
      pagesTotal: run.pagesTotal,
      createdCount: run.createdCount,
      updatedCount: run.updatedCount,
      removedCount: run.removedCount,
      skippedCount: run.skippedCount,
      failedCount: run.failedCount,
      error: run.error,
      createdAt: run.createdAt,
      finishedAt: run.finishedAt,
      items: items
        .filter((item) => item.runId === run.id)
        .map((item) => ({
          id: item.id,
          kbPageId: item.kbPageId,
          title: item.title,
          action: item.action,
          detail: item.detail
        }))
    }))
  };
}

export function startKbSourceOAuthService(organizationId: string, profileId: string, provider: TKbSourceProvider) {
  assertProviderConfigured(provider);
  const state = createKbSourceOAuthState({ organizationId, profileId, provider });

  return { authorizeUrl: buildKbSourceAuthorizeUrl(provider, state) };
}

/**
 * Finishes a connection: checks the signed state belongs to this admin and org, stores the tokens encrypted,
 * and loads the workspace's spaces or top-level pages so the admin can choose what to import.
 * Reconnecting the same workspace refreshes the existing source's tokens instead of adding a second one.
 */
export async function completeKbSourceOAuthService(
  organizationId: string,
  profileId: string,
  input: TKbSourceOAuthComplete
) {
  assertProviderConfigured(input.provider);
  const state = readKbSourceOAuthState(input.state);
  const stateMatches =
    state &&
    state.organizationId === organizationId &&
    state.profileId === profileId &&
    state.provider === input.provider;
  if (!stateMatches) {
    throw new AppError('This connection link expired. Try again.', ErrorCodes.KB_SOURCE_OAUTH_FAILED, 400);
  }

  let exchanged: Awaited<ReturnType<typeof exchangeKbSourceCode>>;
  try {
    exchanged = await exchangeKbSourceCode(input.provider, input.code);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not connect';
    throw new AppError(message, ErrorCodes.KB_SOURCE_OAUTH_FAILED, 400);
  }

  const tokens = {
    accessTokenEncrypted: encryptKbSourceToken(exchanged.tokens.accessToken),
    refreshTokenEncrypted: exchanged.tokens.refreshToken ? encryptKbSourceToken(exchanged.tokens.refreshToken) : null,
    tokenExpiresAt: exchanged.tokens.expiresAt
  };
  const existing = await findKbSourceByAccount(organizationId, input.provider, exchanged.account.externalAccountId);

  let sourceId: string;
  if (existing) {
    await updateKbSource(existing.id, {
      ...tokens,
      lastError: null,
      status: existing.status === 'error' ? 'synced' : existing.status
    });
    sourceId = existing.id;
  } else {
    const created = await createKbSource({
      organizationId,
      provider: input.provider,
      accountName: exchanged.account.accountName,
      accountUrl: exchanged.account.accountUrl,
      externalAccountId: exchanged.account.externalAccountId,
      createdBy: profileId,
      ...tokens
    });
    sourceId = created.id;
  }

  await refreshKbSourceContainersService(organizationId, sourceId);

  return getKbSourceService(organizationId, sourceId);
}

/**
 * Re-reads the source's spaces or top-level pages and their page counts.
 */
export async function refreshKbSourceContainersService(organizationId: string, sourceId: string) {
  await requireSource(organizationId, sourceId);
  const source = await getKbSourceWithCredentials(sourceId);
  const connector = createKbSourceConnector(source!);
  const containers = await connector.listContainers();
  await upsertKbSourceContainers(
    sourceId,
    containers.map((container) => ({
      externalId: container.externalId,
      name: container.name,
      externalUrl: container.url,
      pageCount: container.pageCount
    }))
  );

  return getKbSourceService(organizationId, sourceId);
}

const KB_SOURCE_SPACE_NAMES: Record<TKbSourceProvider, string> = { notion: 'Notion', confluence: 'Confluence' };

type TKbSourceContainerSelection = TKbSourceImport['containers'][number];

/**
 * Resolves where each container lands. A chosen space must belong to the organization; synced containers
 * without one share a new team-only space named after the provider, created here.
 */
async function resolveKbSourceTargets(
  organizationId: string,
  profileId: string,
  provider: TKbSourceProvider,
  containers: TKbSourceContainerSelection[]
): Promise<TKbSourceContainerSelection[]> {
  let newSpaceId: string | null = null;
  const resolved: TKbSourceContainerSelection[] = [];
  for (const container of containers) {
    if (container.targetSpaceId) {
      const space = await getOrganizationKbSpace(organizationId, container.targetSpaceId);
      resolved.push({ ...container, targetSpaceId: space.id });
      continue;
    }

    if (container.isSynced && !newSpaceId) {
      const sortOrder = await getNextKbSpaceSortOrder(organizationId);
      const space = await createKbSpace({
        organizationId,
        name: KB_SOURCE_SPACE_NAMES[provider],
        icon: null,
        visibility: 'team',
        sortOrder,
        createdBy: profileId
      });
      newSpaceId = space.id;
    }

    resolved.push({ ...container, targetSpaceId: container.isSynced ? newSpaceId : null });
  }

  return resolved;
}

/**
 * Saves which spaces or pages to import and where, then starts the first import.
 */
export async function importKbSourceService(
  organizationId: string,
  profileId: string,
  sourceId: string,
  input: TKbSourceImport
) {
  const source = await requireSource(organizationId, sourceId);
  const containers = await resolveKbSourceTargets(organizationId, profileId, source.provider, input.containers);
  await updateKbSourceContainerSelection(sourceId, containers);

  const run = await queueKbSourceRun({
    sourceId,
    organizationId,
    kind: 'import',
    trigger: 'initial',
    triggeredBy: profileId
  });
  if (!run) {
    throw new AppError('This source is already importing', ErrorCodes.KB_SOURCE_RUN_ACTIVE, 409);
  }

  return getKbSourceService(organizationId, sourceId);
}

export async function updateKbSourceService(
  organizationId: string,
  profileId: string,
  sourceId: string,
  input: TKbSourceUpdate
) {
  const source = await requireSource(organizationId, sourceId);
  const schedule = input.schedule ?? source.schedule;
  const scheduleChanged = input.schedule !== undefined && input.schedule !== source.schedule;
  const nextSyncAt = scheduleChanged
    ? nextKbSourceSyncAt(schedule, new Date(source.lastSyncedAt ?? Date.now()))
    : source.nextSyncAt;

  await updateKbSource(sourceId, {
    schedule,
    nextSyncAt,
    skipRestricted: input.skipRestricted ?? source.skipRestricted,
    flagLessons: input.flagLessons ?? source.flagLessons
  });
  if (input.containers) {
    const containers = await resolveKbSourceTargets(organizationId, profileId, source.provider, input.containers);
    await updateKbSourceContainerSelection(sourceId, containers);
  }

  return getKbSourceService(organizationId, sourceId);
}

export async function syncKbSourceNowService(organizationId: string, profileId: string, sourceId: string) {
  await requireSource(organizationId, sourceId);
  const run = await queueKbSourceRun({
    sourceId,
    organizationId,
    kind: 'sync',
    trigger: 'manual',
    triggeredBy: profileId
  });
  if (!run) {
    throw new AppError('A sync is already running', ErrorCodes.KB_SOURCE_RUN_ACTIVE, 409);
  }

  return getKbSourceService(organizationId, sourceId);
}

/**
 * Removes the connection and its stored tokens. Every synced page stays and becomes editable here.
 */
export async function disconnectKbSourceService(organizationId: string, sourceId: string) {
  await requireSource(organizationId, sourceId);
  const detachedPages = await deleteKbSource(organizationId, sourceId);

  return { detachedPages };
}

/**
 * Stops syncing one page so it can be edited here.
 */
export async function detachKbPageService(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  const detached = await detachKbPageSource(kbPageId);
  if (!detached) {
    throw new AppError('This page does not sync from a source', ErrorCodes.KB_PAGE_NOT_SYNCED, 400);
  }

  return { kbPageId };
}

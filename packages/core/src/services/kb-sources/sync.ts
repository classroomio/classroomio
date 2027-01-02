import {
  createKbPage,
  getKbSourceRun,
  getKbSourceWithCredentials,
  insertKbPageVersion,
  insertKbSourceRunItems,
  listKbPageSourcesForSource,
  listKbSourceContainers,
  lockKbPageSourceForSync,
  restoreKbPage,
  softDeleteKbPage,
  updateKbPage,
  updateKbSource,
  updateKbSourceRun,
  upsertKbPageSource,
  type KbPageSourceWithPage
} from '@cio/db/queries/kb';
import type { DbOrTxClient } from '@cio/db/drizzle';
import type { TKbSource, TKbSourceContainer, TKbSourceRunItem, TNewKbPageSource } from '@cio/db/types';
import type { TBlockCreate } from '@cio/utils/validation/block';

import { replaceKbPageBlocks } from '../block/kb-page-block';
import { createKbSourceConnector } from './connector';
import { hashKbSourceContent } from './crypto';
import { storeKbSourceMedia, type KbSourceMediaStore } from './media';
import type { KbSourceConnector, KbSourceContentPart, KbSourceExternalPage } from './types';

const PROGRESS_EVERY = 5;
const NOTION_SAME_MINUTE_WINDOW_MS = 2 * 60 * 1000;
const PATH_SEPARATOR = ' › ';

export interface KbSourceSyncDeps {
  connector?: KbSourceConnector;
  storeMedia?: KbSourceMediaStore;
  now?: () => Date;
}

type RunItem = Pick<TKbSourceRunItem, 'kbPageId' | 'externalId' | 'title' | 'action' | 'detail'>;

export function nextKbSourceSyncAt(schedule: TKbSource['schedule'], from: Date): string | null {
  if (schedule === 'manual') return null;

  const intervalMs = schedule === 'hourly' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;

  return new Date(from.getTime() + intervalMs).toISOString();
}

/** Orders pages so every parent comes before its children; pages whose parent is missing come first. */
export function orderKbSourcePagesParentsFirst(pages: KbSourceExternalPage[]): KbSourceExternalPage[] {
  const byParent = new Map<string | null, KbSourceExternalPage[]>();
  const ids = new Set(pages.map((page) => page.externalId));
  for (const page of pages) {
    const parent = page.parentExternalId && ids.has(page.parentExternalId) ? page.parentExternalId : null;
    const siblings = byParent.get(parent) ?? [];
    siblings.push(page);
    byParent.set(parent, siblings);
  }

  const ordered: KbSourceExternalPage[] = [];
  const queue = [...(byParent.get(null) ?? [])].sort((left, right) => left.position - right.position);
  while (queue.length > 0) {
    const page = queue.shift()!;
    ordered.push(page);
    const children = [...(byParent.get(page.externalId) ?? [])].sort((left, right) => left.position - right.position);
    queue.push(...children);
  }

  return ordered;
}

class KbSourcePageDetachedError extends Error {}

function contentFingerprint(parts: KbSourceContentPart[]) {
  return parts.map((part) => {
    if (part.kind === 'html') return { html: part.html };

    const label = part.kind === 'image' ? part.alt : part.name;

    return { [part.kind]: part.ref, revision: part.revision, label };
  });
}

function noteBlocksText(blocks: TBlockCreate[]): string {
  const noteContents = blocks.filter((block) => block.type === 'note').map((block) => block.content ?? '');

  return noteContents.join('\n');
}

/**
 * Writes a page's blocks and its provenance in one transaction, after locking the provenance row.
 * A page detached or disconnected meanwhile is left alone.
 */
async function writeSyncedPage(
  kbPageId: string,
  blocks: TBlockCreate[],
  provenance: TNewKbPageSource,
  actorProfileId: string
) {
  const withinTransaction = async (tx: DbOrTxClient) => {
    const stillSynced = await lockKbPageSourceForSync(kbPageId, tx);
    if (!stillSynced) throw new KbSourcePageDetachedError('The page was detached during the sync');

    await upsertKbPageSource(provenance, tx);
  };

  await replaceKbPageBlocks(kbPageId, blocks, { actorProfileId, withinTransaction });
}

async function partsToBlocks(
  parts: KbSourceContentPart[],
  owner: { organizationId: string; profileId: string },
  storeMedia: KbSourceMediaStore
): Promise<{ blocks: TBlockCreate[]; notes: string[]; incomplete: boolean }> {
  const blocks: TBlockCreate[] = [];
  const notes: string[] = [];
  let incomplete = false;
  for (const part of parts) {
    if (part.kind === 'html') {
      blocks.push({ type: 'note', data: {}, content: part.html });
      continue;
    }

    const label = part.kind === 'image' ? 'Image' : part.name;
    try {
      const stored = await storeMedia(part, owner);
      if ('block' in stored) {
        blocks.push(stored.block);
      } else {
        notes.push(`${label}: ${stored.skipped}`);
        incomplete ||= Boolean(stored.retry);
      }
    } catch (error) {
      notes.push(`${label}: ${error instanceof Error ? error.message : 'failed'}`);
      incomplete = true;
    }
  }

  return { blocks, notes, incomplete };
}

function markRemoved(existing: KbPageSourceWithPage) {
  const {
    kbPageDeletedAt: _deletedAt,
    kbPageTitle: _title,
    kbPageSortOrder: _sortOrder,
    kbPageSpaceId: _spaceId,
    ...provenance
  } = existing;

  return { ...provenance, externalVersion: null };
}

function needsContentCheck(
  page: KbSourceExternalPage,
  existing: KbPageSourceWithPage,
  provider: TKbSource['provider']
) {
  if (existing.externalVersion !== page.version) return true;
  if (provider !== 'notion') return false;

  const editedAt = Date.parse(page.version);
  const syncedAt = Date.parse(existing.lastSyncedAt);

  return Number.isFinite(editedAt) && Number.isFinite(syncedAt) && syncedAt - editedAt < NOTION_SAME_MINUTE_WINDOW_MS;
}

/**
 * Executes one queued import or sync run: mirrors the selected containers' pages into the knowledge base,
 * records an activity item for every page that changed, and settles the source's status and next sync time.
 * Failures are recorded on the run and the source rather than thrown, so a queue retry never repeats a finished run.
 */
export async function runKbSourceSync(runId: string, deps: KbSourceSyncDeps = {}): Promise<void> {
  const now = deps.now ?? (() => new Date());
  const run = await getKbSourceRun(runId);
  if (!run || run.status !== 'queued') return;

  const source = await getKbSourceWithCredentials(run.sourceId);
  if (!source) return;

  await updateKbSourceRun(runId, { status: 'running', startedAt: now().toISOString() });
  await updateKbSource(source.id, { status: run.kind === 'import' ? 'importing' : 'syncing' });

  const items: RunItem[] = [];
  const counts = { createdCount: 0, updatedCount: 0, removedCount: 0, skippedCount: 0, failedCount: 0 };

  try {
    const connector = deps.connector ?? createKbSourceConnector(source);
    const storeMedia = deps.storeMedia ?? storeKbSourceMedia;
    const owner = { organizationId: source.organizationId, profileId: source.createdBy };
    const containers = (await listKbSourceContainers(source.id)).filter((container) => container.isSynced);
    const containerByExternalId = new Map<string, TKbSourceContainer>(
      containers.map((container) => [container.externalId, container])
    );
    const listed =
      containers.length > 0 ? await connector.listPages(containers.map((container) => container.externalId)) : [];
    const pages = orderKbSourcePagesParentsFirst(listed);
    await updateKbSourceRun(runId, { pagesTotal: pages.length });

    const existingByExternalId = new Map(
      (await listKbPageSourcesForSource(source.id)).map((row) => [row.externalId, row])
    );
    const kbPageIdByExternalId = new Map<string, string>();
    const pathByExternalId = new Map<string, string[]>();
    const listedIds = new Set(pages.map((page) => page.externalId));
    const excluded = new Set<string>();

    for (const [index, page] of pages.entries()) {
      const existing = existingByExternalId.get(page.externalId);
      const container = containerByExternalId.get(page.containerExternalId);
      const parentPath = page.parentExternalId ? pathByExternalId.get(page.parentExternalId) : undefined;
      const path = [...(parentPath ?? [container?.name ?? '']), page.title].filter(Boolean);
      pathByExternalId.set(page.externalId, path);

      try {
        if (existing?.detachedAt) {
          kbPageIdByExternalId.set(page.externalId, existing.kbPageId);
          continue;
        }

        const parentExcluded = page.parentExternalId !== null && excluded.has(page.parentExternalId);
        const restricted = !parentExcluded && source.skipRestricted && (await connector.isRestricted(page));
        if (parentExcluded || restricted) {
          excluded.add(page.externalId);
          const reason = restricted
            ? `Restricted in ${connector.provider === 'confluence' ? 'Confluence' : 'Notion'}`
            : 'Inside a restricted page';
          if (existing && !existing.kbPageDeletedAt) {
            await softDeleteKbPage(existing.kbPageId);
            await upsertKbPageSource(markRemoved(existing));
            items.push({
              kbPageId: existing.kbPageId,
              externalId: page.externalId,
              title: page.title,
              action: 'removed',
              detail: reason
            });
            counts.removedCount += 1;
          } else if (!existing && run.kind === 'import') {
            items.push({
              kbPageId: null,
              externalId: page.externalId,
              title: page.title,
              action: 'skipped',
              detail: reason
            });
            counts.skippedCount += 1;
          }
          continue;
        }

        const parentKbPageId = page.parentExternalId ? (kbPageIdByExternalId.get(page.parentExternalId) ?? null) : null;
        const targetSpaceId = container?.targetSpaceId ?? null;
        const syncedAt = now().toISOString();
        const provenance = {
          sourceId: source.id,
          containerId: container?.id ?? null,
          externalId: page.externalId,
          externalParentId: page.parentExternalId,
          externalUrl: page.url,
          externalPath: path.join(PATH_SEPARATOR),
          externalVersion: page.version,
          lastSyncedAt: syncedAt
        };

        if (!existing) {
          const parts = await connector.fetchContent(page);
          const fingerprint = contentFingerprint(parts);
          const contentHash = hashKbSourceContent(fingerprint);
          const created = await createKbPage({
            organizationId: source.organizationId,
            ownerId: source.createdBy,
            title: page.title,
            origin: 'organization',
            visibility: 'team',
            spaceId: targetSpaceId,
            status: 'published',
            parentId: parentKbPageId,
            sortOrder: page.position
          });
          kbPageIdByExternalId.set(page.externalId, created.id);
          try {
            await upsertKbPageSource({ ...provenance, kbPageId: created.id, externalVersion: null, contentHash: null });
          } catch (error) {
            await softDeleteKbPage(created.id);
            throw error;
          }

          const { blocks, notes, incomplete } = await partsToBlocks(parts, owner, storeMedia);
          const savedProvenance = incomplete
            ? { ...provenance, kbPageId: created.id, externalVersion: null, contentHash: null }
            : { ...provenance, kbPageId: created.id, contentHash };
          await writeSyncedPage(created.id, blocks, savedProvenance, source.createdBy);
          items.push({
            kbPageId: created.id,
            externalId: page.externalId,
            title: page.title,
            action: 'created',
            detail: notes.join('; ') || null
          });
          counts.createdCount += 1;
          continue;
        }

        kbPageIdByExternalId.set(page.externalId, existing.kbPageId);
        if (existing.kbPageDeletedAt) {
          if (existing.externalVersion === page.version) continue;

          await restoreKbPage(existing.kbPageId);
        }

        const moved = existing.externalParentId !== page.parentExternalId;
        const renamed = existing.kbPageTitle !== page.title;
        const reordered = existing.kbPageSortOrder !== page.position;
        const respaced = targetSpaceId !== null && existing.kbPageSpaceId !== targetSpaceId;
        if (moved || renamed || reordered || respaced) {
          await updateKbPage(existing.kbPageId, {
            spaceId: targetSpaceId ?? existing.kbPageSpaceId,
            parentId: parentKbPageId,
            title: page.title,
            sortOrder: page.position,
            updatedAt: syncedAt
          });
        }

        let changeNotes: string[] = [];
        let contentChanged = false;
        if (needsContentCheck(page, existing, source.provider) || existing.kbPageDeletedAt) {
          const parts = await connector.fetchContent(page);
          const fingerprint = contentFingerprint(parts);
          const nextHash = hashKbSourceContent(fingerprint);
          if (nextHash !== existing.contentHash) {
            const { blocks, notes, incomplete } = await partsToBlocks(parts, owner, storeMedia);
            const savedProvenance = incomplete
              ? { ...provenance, kbPageId: existing.kbPageId, externalVersion: null, contentHash: null }
              : { ...provenance, kbPageId: existing.kbPageId, contentHash: nextHash };
            await writeSyncedPage(existing.kbPageId, blocks, savedProvenance, source.createdBy);
            const newContent = noteBlocksText(blocks);
            await insertKbPageVersion({
              kbPageId: existing.kbPageId,
              oldContent: null,
              newContent,
              changedBy: source.createdBy,
              changeSource: 'sync'
            });
            changeNotes = notes;
            contentChanged = true;
          }
        }

        if (!contentChanged) {
          await upsertKbPageSource({ ...provenance, kbPageId: existing.kbPageId, contentHash: existing.contentHash });
        }

        if (contentChanged || renamed || existing.kbPageDeletedAt) {
          items.push({
            kbPageId: existing.kbPageId,
            externalId: page.externalId,
            title: page.title,
            action: 'updated',
            detail: changeNotes.join('; ') || null
          });
          counts.updatedCount += 1;
        } else if (moved || respaced) {
          items.push({
            kbPageId: existing.kbPageId,
            externalId: page.externalId,
            title: page.title,
            action: 'moved',
            detail: path.join(PATH_SEPARATOR)
          });
          counts.updatedCount += 1;
        }
      } catch (error) {
        if (error instanceof KbSourcePageDetachedError) {
          const sourceStillExists = await getKbSourceWithCredentials(source.id);
          if (!sourceStillExists) throw new Error('The source was disconnected during the sync');

          continue;
        }

        items.push({
          kbPageId: existing?.kbPageId ?? null,
          externalId: page.externalId,
          title: page.title,
          action: 'failed',
          detail: error instanceof Error ? error.message : 'Unknown error'
        });
        counts.failedCount += 1;
      } finally {
        if ((index + 1) % PROGRESS_EVERY === 0) await updateKbSourceRun(runId, { pagesDone: index + 1 });
      }
    }

    for (const existing of existingByExternalId.values()) {
      const keep =
        listedIds.has(existing.externalId) || existing.detachedAt !== null || existing.kbPageDeletedAt !== null;
      if (keep) continue;

      await softDeleteKbPage(existing.kbPageId);
      await upsertKbPageSource(markRemoved(existing));
      const stillSelected =
        existing.containerId && containers.some((container) => container.id === existing.containerId);
      items.push({
        kbPageId: existing.kbPageId,
        externalId: existing.externalId,
        title: existing.kbPageTitle,
        action: 'removed',
        detail: stillSelected ? 'Deleted in the source' : 'No longer synced'
      });
      counts.removedCount += 1;
    }

    const finishedAt = now();
    await insertKbSourceRunItems(items.map((item) => ({ ...item, runId })));
    await updateKbSourceRun(runId, {
      ...counts,
      status: 'succeeded',
      pagesDone: pages.length,
      finishedAt: finishedAt.toISOString()
    });
    await updateKbSource(source.id, {
      status: 'synced',
      lastSyncedAt: finishedAt.toISOString(),
      nextSyncAt: nextKbSourceSyncAt(source.schedule, finishedAt),
      lastError: null
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sync failed';
    const finishedAt = now();
    await insertKbSourceRunItems(items.map((item) => ({ ...item, runId })));
    await updateKbSourceRun(runId, {
      ...counts,
      status: 'failed',
      error: message,
      finishedAt: finishedAt.toISOString()
    });
    await updateKbSource(source.id, {
      status: 'error',
      lastError: message,
      nextSyncAt: nextKbSourceSyncAt(source.schedule, finishedAt)
    });
  }
}

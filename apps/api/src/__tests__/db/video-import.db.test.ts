import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  countDownloadingVideoImports,
  countPendingVideoImports,
  claimAssetForHlsEncode,
  createHlsAssetPlaceholder,
  deletePendingVideoImport,
  failConvertingAsset,
  failHlsEncodeUnlessReady,
  findPendingVideoImportBySource,
  getAssetById,
  listStaleVideoImports,
  lockOrgVideoImports,
  markAssetUploadComplete,
  patchVideoImportMarker,
  reapStuckHlsEncodes,
  recordVideoImportSource,
  removeAssetMetadataKey,
  setAssetHlsStatus
} from '@cio/db/queries/assets';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);
const IMPORT_LIMIT = 5;

describe.skipIf(!shouldRun)('video imports from a link (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const organizationId = randomUUID();
  const otherOrganizationId = randomUUID();
  const profileId = randomUUID();

  const createVideo = (metadata?: Record<string, unknown>, orgId = organizationId) =>
    createHlsAssetPlaceholder({
      organizationId: orgId,
      createdByProfileId: profileId,
      title: 'Recording',
      byteSize: null,
      mimeType: 'video/mp4',
      metadata
    });
  const createImport = (orgId = organizationId) => createVideo({ import: { state: 'queued' }, keep: 'me' }, orgId);

  beforeAll(async () => {
    await db
      .insert(schema.user)
      .values({ id: profileId, name: 'Importer', email: `importer-${runId}@video-import.test`, emailVerified: true });
    await db.insert(schema.profile).values({
      id: profileId,
      fullname: 'Importer',
      username: `importer-${runId}`,
      email: `importer-${runId}@video-import.test`
    });
    await db.insert(schema.organization).values([
      { id: organizationId, name: 'Imports', siteName: `imports-${runId}` },
      { id: otherOrganizationId, name: 'Other imports', siteName: `other-imports-${runId}` }
    ]);
  });

  beforeEach(async () => {
    await db.delete(schema.asset).where(eq(schema.asset.organizationId, organizationId));
    await db.delete(schema.asset).where(eq(schema.asset.organizationId, otherOrganizationId));
  });

  afterAll(async () => {
    await db.delete(schema.asset).where(eq(schema.asset.organizationId, organizationId));
    await db.delete(schema.asset).where(eq(schema.asset.organizationId, otherOrganizationId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    await db.delete(schema.organization).where(eq(schema.organization.id, otherOrganizationId));
    await db.delete(schema.profile).where(eq(schema.profile.id, profileId));
    await db.delete(schema.user).where(eq(schema.user.id, profileId));
  });

  it('counts only the imports of the organization that have not finished downloading', async () => {
    const finished = await createImport();
    await markAssetUploadComplete(finished.id, organizationId, `${finished.id}/source.mp4`);
    await createImport();
    await createVideo();
    await createImport(otherOrganizationId);

    expect(await countPendingVideoImports(organizationId)).toBe(1);
  });

  it('counts only the other imports of the organization a worker claimed recently and is still downloading', async () => {
    const self = await createImport();
    const downloading = await createImport();
    const finished = await createImport();
    const abandoned = await createImport();
    const otherOrganization = await createImport(otherOrganizationId);
    await createImport();
    for (const asset of [self, downloading, finished, abandoned]) {
      await patchVideoImportMarker(asset.id, organizationId, { state: 'downloading' });
    }
    await patchVideoImportMarker(otherOrganization.id, otherOrganizationId, { state: 'downloading' });
    await markAssetUploadComplete(finished.id, organizationId, `${finished.id}/source.mp4`);
    await db
      .update(schema.asset)
      .set({ updatedAt: '2026-01-01T00:00:00.000Z' })
      .where(eq(schema.asset.id, abandoned.id));
    const claimedSince = new Date(Date.now() - 60_000).toISOString();

    expect(await countDownloadingVideoImports(organizationId, self.id, claimedSince)).toBe(1);
    expect(await countDownloadingVideoImports(organizationId, downloading.id, claimedSince)).toBe(1);
  });

  it('never reserves more than the limit when requests arrive together', async () => {
    const reserve = () =>
      db.transaction(async (tx) => {
        await lockOrgVideoImports(organizationId, tx);
        const pendingImports = await countPendingVideoImports(organizationId, tx);
        if (pendingImports >= IMPORT_LIMIT) return false;

        await createHlsAssetPlaceholder(
          {
            organizationId,
            createdByProfileId: profileId,
            title: 'Recording',
            byteSize: null,
            mimeType: 'video/mp4',
            metadata: { import: { state: 'queued' } }
          },
          tx
        );

        return true;
      });
    const results = await Promise.all(Array.from({ length: IMPORT_LIMIT + 4 }, reserve));

    expect(results.filter(Boolean)).toHaveLength(IMPORT_LIMIT);
    expect(await countPendingVideoImports(organizationId)).toBe(IMPORT_LIMIT);
  });

  it('deletes an unfinished import of the organization and never a completed video', async () => {
    const unfinished = await createImport();
    const completed = await createImport();
    await markAssetUploadComplete(completed.id, organizationId, `${completed.id}/source.mp4`);

    expect(await deletePendingVideoImport(unfinished.id, otherOrganizationId)).toBeNull();
    expect((await deletePendingVideoImport(unfinished.id, organizationId))?.id).toBe(unfinished.id);
    expect(await deletePendingVideoImport(completed.id, organizationId)).toBeNull();
    expect(await getAssetById(completed.id, organizationId)).not.toBeNull();
  });

  it('does not delete an import a worker touched after the cutoff', async () => {
    const claimed = await createImport();
    const beforeClaim = new Date(Date.now() - 60_000).toISOString();

    expect(await deletePendingVideoImport(claimed.id, organizationId, beforeClaim)).toBeNull();
    expect(
      await deletePendingVideoImport(claimed.id, organizationId, new Date(Date.now() + 60_000).toISOString())
    ).not.toBeNull();
  });

  it('finds the unfinished import of a link, only in the same organization', async () => {
    const asset = await createVideo({ import: { state: 'queued', sourceHash: 'hash-1' } });

    expect((await findPendingVideoImportBySource(organizationId, 'hash-1'))?.id).toBe(asset.id);
    expect(await findPendingVideoImportBySource(organizationId, 'hash-2')).toBeNull();
    expect(await findPendingVideoImportBySource(otherOrganizationId, 'hash-1')).toBeNull();

    await markAssetUploadComplete(asset.id, organizationId, `${asset.id}/source.mp4`);
    expect(await findPendingVideoImportBySource(organizationId, 'hash-1')).toBeNull();
  });

  it('lists imports untouched since the cutoff', async () => {
    const stale = await createImport();
    await createImport();
    await db
      .update(schema.asset)
      .set({ updatedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString() })
      .where(eq(schema.asset.id, stale.id));

    const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const listed = await listStaleVideoImports(cutoff, 1000);
    const listedIds = listed.filter((row) => row.organizationId === organizationId).map((row) => row.id);

    expect(listedIds).toEqual([stale.id]);
  });

  it('lists a downloaded import whose encode already made it active, and never deletes it', async () => {
    const encoded = await createImport();
    const withoutFile = await createImport();
    await markAssetUploadComplete(encoded.id, organizationId, `${encoded.id}/import-run-1.mp4`);
    await db
      .update(schema.asset)
      .set({ status: 'active', updatedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString() })
      .where(inArray(schema.asset.id, [encoded.id, withoutFile.id]));

    const listed = await listStaleVideoImports(new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), 1000);
    const listedIds = listed.filter((row) => row.organizationId === organizationId).map((row) => row.id);

    expect(listedIds).toEqual([encoded.id]);
    expect(await deletePendingVideoImport(encoded.id, organizationId)).toBeNull();
  });

  it('lists a downloaded import whose encode failed, so the import is still resumed', async () => {
    const failed = await createImport();
    const withoutFile = await createImport();
    await markAssetUploadComplete(failed.id, organizationId, `${failed.id}/import-run-1.mp4`);
    await db
      .update(schema.asset)
      .set({ status: 'failed', updatedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString() })
      .where(inArray(schema.asset.id, [failed.id, withoutFile.id]));

    const listed = await listStaleVideoImports(new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), 1000);
    const listedIds = listed.filter((row) => row.organizationId === organizationId).map((row) => row.id);

    expect(listedIds).toEqual([failed.id]);
  });

  it('merges a claim into the import marker and never brings a finished import back', async () => {
    const asset = await createImport();

    const claimed = await patchVideoImportMarker(asset.id, organizationId, { executionId: 'run-1' });
    expect(claimed?.metadata).toEqual({ import: { state: 'queued', executionId: 'run-1' }, keep: 'me' });
    expect(await patchVideoImportMarker(asset.id, otherOrganizationId, { executionId: 'run-2' })).toBeNull();

    await removeAssetMetadataKey(asset.id, organizationId, 'import');
    expect(await patchVideoImportMarker(asset.id, organizationId, { executionId: 'run-2' })).toBeNull();
    expect((await getAssetById(asset.id, organizationId))?.metadata).toEqual({ keep: 'me' });
  });

  it('records a downloaded file only for the run that holds the import', async () => {
    const asset = await createImport();
    const source = { storageKey: `${asset.id}/source.mp4`, byteSize: 12, mimeType: 'video/mp4' };
    await patchVideoImportMarker(asset.id, organizationId, { executionId: 'run-2' });

    expect(await recordVideoImportSource(asset.id, organizationId, 'run-1', source)).toBeNull();
    expect((await recordVideoImportSource(asset.id, organizationId, 'run-2', source))?.storageKey).toBe(
      source.storageKey
    );

    await patchVideoImportMarker(asset.id, organizationId, { executionId: 'run-3' });
    expect(await recordVideoImportSource(asset.id, organizationId, 'run-2', source)).toBeNull();
  });

  it('removes only the import marker from the metadata', async () => {
    const asset = await createImport();

    await removeAssetMetadataKey(asset.id, organizationId, 'import');

    const updated = await getAssetById(asset.id, organizationId);
    expect(updated?.metadata).toEqual({ keep: 'me' });
  });

  it.each([
    ['skipped', 'active'],
    ['failed', 'failed']
  ] as const)(
    'makes an uploaded video %2$s when its encode is %1$s, so it can be managed',
    async (hlsStatus, expectedStatus) => {
      const uploaded = await createVideo();
      await markAssetUploadComplete(uploaded.id, organizationId, `${uploaded.id}/source.mp4`);
      const withoutFile = await createVideo();

      await setAssetHlsStatus(uploaded.id, organizationId, hlsStatus);
      await setAssetHlsStatus(withoutFile.id, organizationId, hlsStatus);

      expect(await getAssetById(uploaded.id, organizationId)).toMatchObject({ status: expectedStatus, hlsStatus });
      expect(await getAssetById(withoutFile.id, organizationId)).toMatchObject({ status: 'processing', hlsStatus });
    }
  );

  it('leaves a video processing while its encode is still running, until the encode is given up on', async () => {
    const asset = await createVideo();
    await markAssetUploadComplete(asset.id, organizationId, `${asset.id}/source.mp4`);
    await setAssetHlsStatus(asset.id, organizationId, 'converting');
    expect(await getAssetById(asset.id, organizationId)).toMatchObject({ status: 'processing' });

    await reapStuckHlsEncodes(new Date(Date.now() + 60_000).toISOString());

    expect(await getAssetById(asset.id, organizationId)).toMatchObject({ status: 'failed', hlsStatus: 'failed' });
  });

  it('keeps an archived video archived when its encode fails', async () => {
    const asset = await createVideo();
    await markAssetUploadComplete(asset.id, organizationId, `${asset.id}/source.mp4`);
    await db.update(schema.asset).set({ status: 'archived' }).where(eq(schema.asset.id, asset.id));

    await setAssetHlsStatus(asset.id, organizationId, 'failed');

    expect(await getAssetById(asset.id, organizationId)).toMatchObject({ status: 'archived' });
  });

  it('records a failed status when the encoder reports a failure mid-conversion', async () => {
    const asset = await createVideo();
    await markAssetUploadComplete(asset.id, organizationId, `${asset.id}/source.mp4`);
    await db.update(schema.asset).set({ hlsStatus: 'converting', hlsAttempt: 1 }).where(eq(schema.asset.id, asset.id));

    const failed = await failConvertingAsset(asset.id, organizationId, 1);

    expect(failed).toBe(true);
    expect(await getAssetById(asset.id, organizationId)).toMatchObject({ status: 'failed', hlsStatus: 'failed' });
  });

  it('records a failed status when a dispatch exhausts its capacity-wait budget', async () => {
    const asset = await createVideo();
    await markAssetUploadComplete(asset.id, organizationId, `${asset.id}/source.mp4`);

    const failed = await failHlsEncodeUnlessReady(asset.id, organizationId);

    expect(failed).toBe(true);
    expect(await getAssetById(asset.id, organizationId)).toMatchObject({ status: 'failed', hlsStatus: 'failed' });
  });

  it('does not stomp a dispatch that already finished ready', async () => {
    const asset = await createVideo();
    await markAssetUploadComplete(asset.id, organizationId, `${asset.id}/source.mp4`);
    await db.update(schema.asset).set({ hlsStatus: 'ready' }).where(eq(schema.asset.id, asset.id));

    const failed = await failHlsEncodeUnlessReady(asset.id, organizationId);

    expect(failed).toBe(false);
    expect(await getAssetById(asset.id, organizationId)).toMatchObject({ status: 'processing', hlsStatus: 'ready' });
  });

  it('clears a failed status when a retry actually starts converting again', async () => {
    const asset = await createVideo();
    await markAssetUploadComplete(asset.id, organizationId, `${asset.id}/source.mp4`);
    await failHlsEncodeUnlessReady(asset.id, organizationId);
    expect(await getAssetById(asset.id, organizationId)).toMatchObject({ status: 'failed', hlsStatus: 'failed' });

    const claimed = await claimAssetForHlsEncode(asset.id, organizationId);

    expect(claimed).toMatchObject({ status: 'processing', hlsStatus: 'converting' });
  });

  it('keeps an archived video archived when a retry claims it', async () => {
    const asset = await createVideo();
    await markAssetUploadComplete(asset.id, organizationId, `${asset.id}/source.mp4`);
    await failHlsEncodeUnlessReady(asset.id, organizationId);
    await db.update(schema.asset).set({ status: 'archived' }).where(eq(schema.asset.id, asset.id));

    const claimed = await claimAssetForHlsEncode(asset.id, organizationId);

    expect(claimed).toMatchObject({ status: 'archived', hlsStatus: 'converting' });
  });
});

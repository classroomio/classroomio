import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  env: { PUBLIC_IS_SELFHOSTED: 'true', MEDIA_IMPORT_ALLOW_PRIVATE_NETWORKS: 'true' } as Record<string, string>,
  getAssetById: vi.fn(),
  countDownloadingVideoImports: vi.fn(),
  patchVideoImportMarker: vi.fn(),
  recordVideoImportSource: vi.fn(),
  deletePendingVideoImport: vi.fn(),
  listStaleVideoImports: vi.fn(),
  lockOrgVideoImports: vi.fn(),
  uploadStreamToVideoBucket: vi.fn(),
  deleteVideoObject: vi.fn(),
  abortUnfinishedVideoUploads: vi.fn(),
  completeVideoUpload: vi.fn(),
  isVideoImportJobLive: vi.fn(),
  queueAssetStorageCleanup: vi.fn()
}));

vi.mock('@cio/core/config/env', () => ({ env: mocks.env }));
vi.mock('@cio/core/config/upload-limits', () => ({ getUploadLimits: () => ({ videoBytes: 64 }) }));
vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: (run: (tx: string) => unknown) => run('tx') }
}));
vi.mock('@cio/db/queries/assets', () => ({
  countDownloadingVideoImports: mocks.countDownloadingVideoImports,
  getAssetById: mocks.getAssetById,
  patchVideoImportMarker: mocks.patchVideoImportMarker,
  recordVideoImportSource: mocks.recordVideoImportSource,
  deletePendingVideoImport: mocks.deletePendingVideoImport,
  listStaleVideoImports: mocks.listStaleVideoImports,
  lockOrgVideoImports: mocks.lockOrgVideoImports
}));
vi.mock('@cio/core/utils/s3', () => ({
  uploadStreamToVideoBucket: mocks.uploadStreamToVideoBucket,
  deleteVideoObject: mocks.deleteVideoObject,
  abortUnfinishedVideoUploads: mocks.abortUnfinishedVideoUploads
}));
vi.mock('@cio/core/services/assets/video-upload', () => ({
  VIDEO_IMPORT_METADATA_KEY: 'import',
  completeVideoUpload: mocks.completeVideoUpload,
  describeUnacceptedVideoStages: (stages: string[]) => stages.join(' and ')
}));
vi.mock('@cio/core/config/storage', () => ({ getStorageConfig: () => ({ bucketVideos: 'videos' }) }));
vi.mock('@cio/core/services/assets/assets', () => ({ queueAssetStorageCleanup: mocks.queueAssetStorageCleanup }));
vi.mock('@cio/jobs', async () => {
  const { withQueueDeadline } = await import('../../../../packages/jobs/src/deadline');

  return { isVideoImportJobLive: mocks.isVideoImportJobLive, withQueueDeadline };
});

import {
  buildVideoImportMetadata,
  describeVideoImportRejection,
  discardFailedVideoImport,
  discardVideoImport,
  getVideoImportUrlPolicy,
  probeVideoImportSource,
  reapStaleVideoImports,
  resolveVideoImportSource,
  runVideoImport,
  VIDEO_IMPORT_REAP_BUDGET_MS,
  VIDEO_IMPORT_STALE_AFTER_MS
} from '@cio/core/services/assets/video-import';

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

const ORG_ID = 'org-1';
const ASSET_ID = 'asset-1';
let storedAsset: TStoredAsset | null = null;
const routes = new Map<string, Handler>();
let server: http.Server;
let origin = '';

type TStoredAsset = {
  id: string;
  organizationId: string;
  kind: string;
  status: string;
  storageKey: string | null;
  createdByProfileId: string | null;
  updatedAt: string;
  metadata: { import?: Record<string, unknown> };
};

function pendingAsset(overrides: Partial<TStoredAsset> = {}): TStoredAsset {
  return {
    id: ASSET_ID,
    organizationId: ORG_ID,
    kind: 'video',
    status: 'processing',
    storageKey: null,
    createdByProfileId: 'profile-1',
    updatedAt: '2026-12-16T00:00:00.000Z',
    metadata: { import: { state: 'queued', sourceHost: '127.0.0.1', startedAt: '2026-12-16T00:00:00.000Z' } },
    ...overrides
  };
}

function importInput(path: string) {
  return { assetId: ASSET_ID, organizationId: ORG_ID, actorId: 'profile-1', sourceUrl: `${origin}${path}` };
}

beforeAll(async () => {
  server = http.createServer((request, response) => {
    const handler = routes.get(request.url ?? '');
    if (!handler) {
      response.statusCode = 404;
      response.end('missing');
      return;
    }

    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  origin = `http://127.0.0.1:${port}`;

  routes.set('/download?id=1', (_request, response) => {
    response.setHeader('content-type', 'application/octet-stream');
    response.setHeader('content-disposition', 'attachment; filename="Weekly class.mov"');
    response.setHeader('content-length', '12');
    response.end('video-bytes!');
  });
  routes.set('/recording.mp4', (_request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.end('video-bytes!');
  });
  routes.set('/sign-in', (_request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end('<html>Sign in</html>');
  });
  routes.set('/busy.mp4', (_request, response) => {
    response.statusCode = 503;
    response.end();
  });
  routes.set('/declared-huge.mp4', (_request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.setHeader('content-length', '1000');
    response.end('x'.repeat(1000));
  });
  routes.set('/streamed-huge.mp4', (_request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.write('x'.repeat(50));
    response.end('x'.repeat(50));
  });
  routes.set('/empty.mp4', (_request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.flushHeaders();
    response.end();
  });
  routes.set('/declared-empty.mp4', (_request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.setHeader('content-length', '0');
    response.end();
  });
  routes.set('/notes.pdf', (_request, response) => {
    response.setHeader('content-type', 'application/pdf');
    response.end('%PDF-1.7');
  });
  routes.set('/page.mp4', (_request, response) => {
    response.setHeader('content-type', 'text/html');
    response.end('<html>Preview</html>');
  });
  routes.set(`/${'n'.repeat(300)}.mp4`, (_request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.end('video-bytes!');
  });
  routes.set('/drops.mp4', (_request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.setHeader('content-length', '40');
    response.write('first');
    setTimeout(() => response.destroy(), 20);
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
  mocks.env.MEDIA_IMPORT_ALLOW_PRIVATE_NETWORKS = 'true';
  storedAsset = pendingAsset();
  mocks.getAssetById.mockReset();
  mocks.getAssetById.mockImplementation(async () => storedAsset);
  mocks.countDownloadingVideoImports.mockResolvedValue(0);
  mocks.patchVideoImportMarker.mockImplementation(
    async (_assetId: string, _orgId: string, patch: Record<string, unknown>) => {
      const marker = storedAsset?.metadata.import;
      if (!storedAsset || !marker) return null;

      storedAsset = { ...storedAsset, metadata: { import: { ...marker, ...patch } } };

      return storedAsset;
    }
  );
  mocks.recordVideoImportSource.mockImplementation(
    async (_assetId: string, _orgId: string, executionId: string, source: Record<string, unknown>) => {
      if (!storedAsset || storedAsset.metadata.import?.executionId !== executionId) return null;

      storedAsset = { ...storedAsset, ...source };

      return storedAsset;
    }
  );
  mocks.deleteVideoObject.mockResolvedValue(undefined);
  mocks.abortUnfinishedVideoUploads.mockResolvedValue(undefined);
  mocks.completeVideoUpload.mockResolvedValue({
    assetId: ASSET_ID,
    storageKey: `${ASSET_ID}/source.mp4`,
    unacceptedStages: []
  });
  mocks.isVideoImportJobLive.mockResolvedValue(false);
  mocks.queueAssetStorageCleanup.mockResolvedValue(undefined);
  mocks.listStaleVideoImports.mockReset();
  mocks.deletePendingVideoImport.mockReset();
  mocks.uploadStreamToVideoBucket.mockImplementation(async (_key: string, body: AsyncIterable<Buffer>) => {
    let bytes = 0;
    for await (const chunk of body) bytes += chunk.length;

    return bytes;
  });
});

describe('resolveVideoImportSource', () => {
  it("rewrites a Google Drive file link to Drive's direct download", () => {
    expect(resolveVideoImportSource('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing')).toBe(
      'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOp&export=download&confirm=t'
    );
  });

  it('leaves every other link as given', () => {
    expect(resolveVideoImportSource(' https://zoom.us/rec/download/abc?access_token=t ')).toBe(
      'https://zoom.us/rec/download/abc?access_token=t'
    );
  });
});

describe('describeVideoImportRejection', () => {
  const DRIVE_LINK = 'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOp&export=download&confirm=t';
  const ZOOM_LINK = 'https://zoom.us/rec/download/abc?access_token=t';
  const OTHER_LINK = 'https://cdn.example.com/class.mp4';

  it('says Google asked to sign in and names folder and Workspace sharing', () => {
    const message = describeVideoImportRejection(DRIVE_LINK, {
      kind: 'web_page',
      finalUrl: 'https://accounts.google.com/v3/signin/identifier?continue=x'
    });

    expect(message).toContain('Google asked to sign in');
    expect(message).toContain('or the folder it is in');
    expect(message).toContain('Google Workspace');
  });

  it('says Google returned a page when it did not ask to sign in', () => {
    const message = describeVideoImportRejection(DRIVE_LINK, { kind: 'web_page', finalUrl: DRIVE_LINK });

    expect(message).toContain('Google returned a page instead of the file');
    expect(message).toContain('Anyone with the link');
  });

  it('says Google could not find the file on a 404', () => {
    const message = describeVideoImportRejection(DRIVE_LINK, { kind: 'status', status: 404 });

    expect(message).toContain('Google could not find the file');
    expect(message).toContain('Anyone with the link');
  });

  it('asks to try again later when the source is busy, whatever the host', () => {
    expect(describeVideoImportRejection(DRIVE_LINK, { kind: 'status', status: 503 })).toBe(
      'The link returned HTTP 503. Try again later.'
    );
  });

  it('gives the same not-a-video message for every host', () => {
    const expected = 'The file is not a video. Use an MP4, MOV, AVI or MKV file.';

    expect(describeVideoImportRejection(DRIVE_LINK, { kind: 'not_video' })).toBe(expected);
    expect(describeVideoImportRejection(ZOOM_LINK, { kind: 'not_video' })).toBe(expected);
    expect(describeVideoImportRejection(OTHER_LINK, { kind: 'not_video' })).toBe(expected);
  });

  it("points Zoom links at Zoom's recording settings", () => {
    const message = describeVideoImportRejection(ZOOM_LINK, { kind: 'web_page', finalUrl: ZOOM_LINK });

    expect(message).toContain('Allow cloud recording sharing');
  });

  it('asks other links for a direct download', () => {
    expect(describeVideoImportRejection(OTHER_LINK, { kind: 'status', status: 403 })).toBe(
      'The link returned HTTP 403. Use a link that downloads an MP4, MOV, AVI or MKV file without signing in.'
    );
  });
});

describe('getVideoImportUrlPolicy', () => {
  it('allows private networks only on a self-hosted install that opts in', () => {
    expect(getVideoImportUrlPolicy()).toEqual({ allowPrivateNetworks: true });

    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
    expect(getVideoImportUrlPolicy()).toEqual({ allowPrivateNetworks: false });

    mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
    mocks.env.MEDIA_IMPORT_ALLOW_PRIVATE_NETWORKS = 'false';
    expect(getVideoImportUrlPolicy()).toEqual({ allowPrivateNetworks: false });
  });
});

describe('buildVideoImportMetadata', () => {
  it('records the host but never the link', () => {
    const metadata = buildVideoImportMetadata('https://zoom.us/rec/download/abc?access_token=secret');

    expect(metadata.import).toMatchObject({ state: 'queued', sourceHost: 'zoom.us' });
    expect(JSON.stringify(metadata)).not.toContain('secret');
  });
});

describe('probeVideoImportSource', () => {
  it('reads the type and name from the download headers', async () => {
    await expect(probeVideoImportSource(`${origin}/download?id=1`)).resolves.toEqual({
      mimeType: 'video/quicktime',
      fileName: 'Weekly class.mov',
      byteSize: 12
    });
  });

  it('reports a sign-in page as not a video', async () => {
    await expect(probeVideoImportSource(`${origin}/sign-in`)).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_NOT_VIDEO',
      statusCode: 422,
      retryable: false,
      message: expect.stringContaining('returned a web page instead of the video')
    });
  });

  it('marks a busy source as retryable and a missing one as not', async () => {
    await expect(probeVideoImportSource(`${origin}/busy.mp4`)).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_UNAVAILABLE',
      retryable: true
    });
    await expect(probeVideoImportSource(`${origin}/gone.mp4`)).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_UNAVAILABLE',
      retryable: false
    });
  });

  it('refuses a declared size over the limit', async () => {
    await expect(probeVideoImportSource(`${origin}/declared-huge.mp4`)).rejects.toMatchObject({
      statusCode: 413,
      code: 'VALIDATION_ERROR'
    });
  });

  it('reports a web page at a link that ends in .mp4 as not a video', async () => {
    await expect(probeVideoImportSource(`${origin}/page.mp4`)).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_NOT_VIDEO',
      message: expect.stringContaining('returned a web page instead of the video')
    });
  });

  it('says a file that is not a video is not one, without a sharing hint', async () => {
    await expect(probeVideoImportSource(`${origin}/notes.pdf`)).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_NOT_VIDEO',
      retryable: false,
      message: 'The file is not a video. Use an MP4, MOV, AVI or MKV file.'
    });
  });

  it('refuses a Google Drive link that names no file before downloading anything', async () => {
    await expect(probeVideoImportSource('https://drive.google.com/?id/export=download')).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_NOT_VIDEO',
      statusCode: 422,
      retryable: false,
      message: expect.stringContaining('not a link to a Google Drive file')
    });
  });

  it('reports the URL policy before a Drive link that names no file', async () => {
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';

    await expect(probeVideoImportSource('http://drive.google.com/?id/export=download')).rejects.toMatchObject({
      code: 'IMPORT_URL_NOT_ALLOWED',
      statusCode: 422,
      retryable: false
    });
    await expect(probeVideoImportSource('https://drive.google.com:8443/?id/export=download')).rejects.toMatchObject({
      code: 'IMPORT_URL_NOT_ALLOWED',
      statusCode: 422,
      retryable: false
    });
    await expect(probeVideoImportSource('https://drive.google.com/?id/export=download')).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_NOT_VIDEO',
      statusCode: 422,
      retryable: false,
      message: expect.stringContaining('not a link to a Google Drive file')
    });
  });

  it('refuses a file the source declares empty', async () => {
    await expect(probeVideoImportSource(`${origin}/declared-empty.mp4`)).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_NOT_VIDEO',
      retryable: false
    });
  });

  it('shortens a file name too long to be a title', async () => {
    const source = await probeVideoImportSource(`${origin}/${'n'.repeat(300)}.mp4`);

    expect(source.fileName).toHaveLength(255);
  });

  it('refuses private addresses unless the install opts in', async () => {
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';

    await expect(probeVideoImportSource(`${origin}/recording.mp4`)).rejects.toMatchObject({
      code: 'IMPORT_URL_NOT_ALLOWED',
      statusCode: 422,
      retryable: false
    });
  });
});

describe('runVideoImport', () => {
  const IMPORT_FILE_KEY = new RegExp(`^${ASSET_ID}/import-[0-9a-f-]{36}\\.mp4$`);

  const expectOnlyOwnFileDeleted = () => {
    const [writtenKey] = mocks.uploadStreamToVideoBucket.mock.calls[0];

    expect(writtenKey).toMatch(IMPORT_FILE_KEY);
    expect(mocks.deleteVideoObject.mock.calls).toEqual([[writtenKey]]);
  };

  it('streams the file into storage and completes it like an upload', async () => {
    const result = await runVideoImport(importInput('/recording.mp4'));

    expect(result).toEqual({ status: 'imported' });
    expect(mocks.lockOrgVideoImports).toHaveBeenCalledWith(ORG_ID, 'tx');
    expect(mocks.patchVideoImportMarker).toHaveBeenCalledWith(
      ASSET_ID,
      ORG_ID,
      expect.objectContaining({ state: 'downloading', executionId: expect.any(String) }),
      'tx'
    );
    expect(mocks.uploadStreamToVideoBucket).toHaveBeenCalledWith(
      expect.stringMatching(IMPORT_FILE_KEY),
      expect.anything(),
      'video/mp4',
      expect.any(AbortSignal)
    );
    expect(mocks.recordVideoImportSource).toHaveBeenCalledWith(ASSET_ID, ORG_ID, expect.any(String), {
      storageKey: expect.stringMatching(IMPORT_FILE_KEY),
      byteSize: 12,
      mimeType: 'video/mp4'
    });
    expect(mocks.completeVideoUpload).toHaveBeenCalledWith(ORG_ID, 'profile-1', ASSET_ID, 'queued');
  });

  it('waits without claiming while the organization is downloading another import', async () => {
    mocks.countDownloadingVideoImports.mockResolvedValue(1);

    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'waiting' });
    expect(mocks.countDownloadingVideoImports).toHaveBeenCalledWith(ORG_ID, ASSET_ID, expect.any(String), 'tx');
    expect(mocks.patchVideoImportMarker).not.toHaveBeenCalled();
    expect(mocks.uploadStreamToVideoBucket).not.toHaveBeenCalled();
    expect(storedAsset?.metadata.import?.state).toBe('queued');
  });

  it('only counts download claims recent enough to belong to a running worker', async () => {
    const before = Date.now();
    await runVideoImport(importInput('/recording.mp4'));

    const claimedSince = Date.parse(mocks.countDownloadingVideoImports.mock.calls[0][2]);
    const twoHoursFifteen = (2 * 60 + 15) * 60 * 1000;
    // The service reads the clock after `before`, so bound the claim window from both sides.
    expect(claimedSince).toBeGreaterThanOrEqual(before - twoHoursFifteen);
    expect(claimedSince).toBeLessThanOrEqual(Date.now() - twoHoursFifteen);
  });

  it('finishes an already downloaded video without waiting for the organization', async () => {
    storedAsset = pendingAsset({ storageKey: `${ASSET_ID}/source.mp4` });
    mocks.countDownloadingVideoImports.mockResolvedValue(1);

    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'imported' });
    expect(mocks.countDownloadingVideoImports).not.toHaveBeenCalled();
    expect(mocks.completeVideoUpload).toHaveBeenCalledWith(ORG_ID, 'profile-1', ASSET_ID, 'queued');
  });

  it('fails as retryable when a processing stage could not be queued', async () => {
    mocks.completeVideoUpload.mockResolvedValue({
      assetId: ASSET_ID,
      storageKey: `${ASSET_ID}/source.mp4`,
      unacceptedStages: ['media', 'hls']
    });

    await expect(runVideoImport(importInput('/recording.mp4'))).rejects.toMatchObject({
      code: 'MEDIA_PROCESSING_NOT_QUEUED',
      statusCode: 503,
      retryable: true
    });
  });

  it('skips an asset that is no longer a pending import', async () => {
    storedAsset = pendingAsset({ status: 'archived' });
    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'skipped' });

    storedAsset = pendingAsset({ metadata: {} });
    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'skipped' });

    storedAsset = null;
    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'skipped' });

    expect(mocks.uploadStreamToVideoBucket).not.toHaveBeenCalled();
  });

  it('stops a download that passes the limit without declaring its size, and removes the partial file', async () => {
    await expect(runVideoImport(importInput('/streamed-huge.mp4'))).rejects.toMatchObject({
      statusCode: 413,
      retryable: false
    });
    expectOnlyOwnFileDeleted();
    expect(mocks.completeVideoUpload).not.toHaveBeenCalled();
  });

  it('finishes a video an interrupted run had already stored without downloading it again', async () => {
    storedAsset = pendingAsset({ storageKey: `${ASSET_ID}/source.mp4` });

    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'imported' });
    expect(mocks.uploadStreamToVideoBucket).not.toHaveBeenCalled();
    expect(mocks.completeVideoUpload).toHaveBeenCalledWith(ORG_ID, 'profile-1', ASSET_ID, 'queued');
  });

  it('clears the half-finished upload and completed leftovers of a stopped run, then starts again', async () => {
    storedAsset = pendingAsset({ metadata: { import: { state: 'downloading', executionId: 'run-1' } } });
    mocks.abortUnfinishedVideoUploads.mockRejectedValue(new Error('storage busy'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);

    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'imported' });
    expect(mocks.abortUnfinishedVideoUploads).toHaveBeenCalledWith(`${ASSET_ID}/import-run-1`);
    expect(mocks.deleteVideoObject.mock.calls.map(([key]) => key).sort()).toEqual([
      `${ASSET_ID}/import-run-1.avi`,
      `${ASSET_ID}/import-run-1.mkv`,
      `${ASSET_ID}/import-run-1.mov`,
      `${ASSET_ID}/import-run-1.mp4`
    ]);
  });

  it('hands what storage refuses to delete to the cleanup job before the import forgets it', async () => {
    storedAsset = pendingAsset({ metadata: { import: { state: 'downloading', executionId: 'run-1' } } });
    mocks.abortUnfinishedVideoUploads.mockRejectedValue(new Error('storage busy'));
    mocks.deleteVideoObject.mockImplementation(async (key: string) => {
      if (key.endsWith('.mp4')) throw new Error('storage busy');
    });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'imported' });
    logged.mockRestore();

    expect(mocks.queueAssetStorageCleanup.mock.calls).toEqual([
      [
        {
          assetId: ASSET_ID,
          organizationId: ORG_ID,
          prefixes: [],
          keys: [{ bucket: 'videos', key: `${ASSET_ID}/import-run-1.mp4` }],
          unfinishedVideoUploadPrefixes: [`${ASSET_ID}/import-run-1`]
        }
      ]
    ]);
  });

  it('has nothing to clear on a first run', async () => {
    await runVideoImport(importInput('/recording.mp4'));

    expect(mocks.queueAssetStorageCleanup).not.toHaveBeenCalled();

    expect(mocks.abortUnfinishedVideoUploads).not.toHaveBeenCalled();
    expect(mocks.deleteVideoObject).not.toHaveBeenCalled();
  });

  const uploadThen = (change: () => void, outcome: 'finishes' | 'fails' = 'finishes') =>
    mocks.uploadStreamToVideoBucket.mockImplementation(async (_key: string, body: AsyncIterable<Buffer>) => {
      for await (const _chunk of body);
      change();
      if (outcome === 'fails') throw new Error('storage rejected the part');

      return 12;
    });

  it('leaves no file behind when the video was deleted during the download', async () => {
    uploadThen(() => {
      storedAsset = null;
    });

    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'skipped' });
    expectOnlyOwnFileDeleted();
    expect(mocks.completeVideoUpload).not.toHaveBeenCalled();
  });

  it.each(['finishes', 'fails'] as const)(
    "leaves a newer run's file alone when the stalled run of the same job %s",
    async (outcome) => {
      uploadThen(() => {
        storedAsset = pendingAsset({
          metadata: { import: { state: 'downloading', attemptId: 'attempt-1', executionId: 'newer-run' } }
        });
      }, outcome);

      await expect(runVideoImport({ ...importInput('/recording.mp4'), attemptId: 'attempt-1' })).resolves.toEqual({
        status: 'skipped'
      });
      expectOnlyOwnFileDeleted();
      expect(mocks.completeVideoUpload).not.toHaveBeenCalled();
      expect(storedAsset?.storageKey).toBeNull();
    }
  );

  it.each(['finishes', 'fails'] as const)(
    'leaves a finished import alone when a stalled run %s after it',
    async (outcome) => {
      uploadThen(() => {
        storedAsset = pendingAsset({ storageKey: `${ASSET_ID}/source.mp4`, metadata: {} });
      }, outcome);

      await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'skipped' });
      expectOnlyOwnFileDeleted();
      expect(mocks.completeVideoUpload).not.toHaveBeenCalled();
    }
  );

  it('keeps a file another run stored between its read and its claim', async () => {
    mocks.getAssetById.mockResolvedValueOnce(pendingAsset({ metadata: { import: { state: 'downloading' } } }));
    storedAsset = pendingAsset({ storageKey: `${ASSET_ID}/source.mp4` });

    await expect(runVideoImport(importInput('/recording.mp4'))).resolves.toEqual({ status: 'imported' });
    expect(mocks.deleteVideoObject).not.toHaveBeenCalled();
    expect(mocks.uploadStreamToVideoBucket).not.toHaveBeenCalled();
  });

  it('retries a download whose connection dropped part way', async () => {
    await expect(runVideoImport(importInput('/drops.mp4'))).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_UNAVAILABLE',
      retryable: true
    });
    expectOnlyOwnFileDeleted();
  });

  it('refuses an empty file', async () => {
    await expect(runVideoImport(importInput('/empty.mp4'))).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_NOT_VIDEO',
      retryable: false
    });
    expectOnlyOwnFileDeleted();
    expect(mocks.recordVideoImportSource).not.toHaveBeenCalled();
  });
});

describe('discardVideoImport', () => {
  it('removes the row and every file its last run could have written', async () => {
    mocks.deletePendingVideoImport.mockResolvedValue(
      pendingAsset({ metadata: { import: { state: 'downloading', executionId: 'run-1' } } })
    );

    await expect(discardVideoImport(ASSET_ID, ORG_ID)).resolves.toBe(true);
    expect(mocks.deleteVideoObject.mock.calls.map(([key]) => key).sort()).toEqual([
      `${ASSET_ID}/import-run-1.avi`,
      `${ASSET_ID}/import-run-1.mkv`,
      `${ASSET_ID}/import-run-1.mov`,
      `${ASSET_ID}/import-run-1.mp4`
    ]);
    expect(mocks.abortUnfinishedVideoUploads).toHaveBeenCalledWith(`${ASSET_ID}/import-run-1`);
  });

  it('leaves files alone when the asset is no longer a pending import', async () => {
    mocks.deletePendingVideoImport.mockResolvedValue(null);

    await expect(discardVideoImport(ASSET_ID, ORG_ID)).resolves.toBe(false);
    expect(mocks.deleteVideoObject).not.toHaveBeenCalled();
  });

  it('discardFailedVideoImport leaves a re-accepted import whose replacement job is live', async () => {
    mocks.getAssetById.mockResolvedValue(pendingAsset());
    mocks.isVideoImportJobLive.mockResolvedValue(true);

    await expect(discardFailedVideoImport(ASSET_ID, ORG_ID)).resolves.toBe(false);
    expect(mocks.deletePendingVideoImport).not.toHaveBeenCalled();
  });

  it('discardFailedVideoImport leaves a row a newer generation has claimed', async () => {
    mocks.getAssetById.mockResolvedValue(
      pendingAsset({ metadata: { import: { state: 'queued', attemptId: 'attempt-2' } } })
    );

    await expect(discardFailedVideoImport(ASSET_ID, ORG_ID, 'attempt-1')).resolves.toBe(false);
    expect(mocks.deletePendingVideoImport).not.toHaveBeenCalled();
  });

  it('discardFailedVideoImport only deletes the row as read, so a refresh after the read survives', async () => {
    mocks.getAssetById.mockResolvedValue(pendingAsset());
    mocks.isVideoImportJobLive.mockResolvedValue(false);
    mocks.deletePendingVideoImport.mockResolvedValue(pendingAsset());

    await expect(discardFailedVideoImport(ASSET_ID, ORG_ID)).resolves.toBe(true);
    expect(mocks.deletePendingVideoImport).toHaveBeenCalledWith(
      ASSET_ID,
      ORG_ID,
      '2026-12-16T00:00:00.001Z',
      undefined,
      undefined
    );
  });
});

describe('reapStaleVideoImports', () => {
  const now = Date.parse('2026-12-16T12:00:00.000Z');
  const cutoffIso = new Date(now - VIDEO_IMPORT_STALE_AFTER_MS).toISOString();

  it('removes imports untouched for longer than the stale window under the import lock', async () => {
    mocks.listStaleVideoImports.mockResolvedValue([
      { id: 'asset-a', organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:00.000Z' },
      { id: 'asset-b', organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:01.000Z' }
    ]);
    mocks.deletePendingVideoImport.mockResolvedValueOnce(pendingAsset()).mockResolvedValueOnce(null);

    await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: ['asset-a'], resumed: [] });
    expect(mocks.lockOrgVideoImports).toHaveBeenCalledWith(ORG_ID, 'tx');
    expect(mocks.deletePendingVideoImport).toHaveBeenCalledWith('asset-a', ORG_ID, cutoffIso, 'tx');
    expect(mocks.listStaleVideoImports).toHaveBeenCalledWith(cutoffIso, 100);
  });

  it('hands what a removed import left to the storage cleanup queue instead of waiting on storage itself', async () => {
    mocks.listStaleVideoImports.mockResolvedValue([
      { id: ASSET_ID, organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:00.000Z' }
    ]);
    mocks.deletePendingVideoImport.mockResolvedValueOnce(
      pendingAsset({ metadata: { import: { state: 'downloading', executionId: 'run-1' } } })
    );

    await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [ASSET_ID], resumed: [] });

    expect(mocks.deleteVideoObject).not.toHaveBeenCalled();
    expect(mocks.abortUnfinishedVideoUploads).not.toHaveBeenCalled();
    expect(mocks.queueAssetStorageCleanup).toHaveBeenCalledWith({
      assetId: ASSET_ID,
      organizationId: ORG_ID,
      prefixes: [],
      keys: ['mp4', 'mov', 'avi', 'mkv'].map((extension) => ({
        bucket: 'videos',
        key: `${ASSET_ID}/import-run-1.${extension}`
      })),
      unfinishedVideoUploadPrefixes: [`${ASSET_ID}/import-run-1`]
    });
  });

  describe('a downloaded video whose processing was never queued', () => {
    const stale = [{ id: ASSET_ID, organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:00.000Z' }];

    beforeEach(() => {
      mocks.listStaleVideoImports.mockResolvedValue(stale);
      storedAsset = pendingAsset({ storageKey: `${ASSET_ID}/source.mp4` });
    });

    it('queues its processing again and never deletes it', async () => {
      await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [], resumed: [ASSET_ID] });
      expect(mocks.completeVideoUpload).toHaveBeenCalledWith(ORG_ID, 'profile-1', ASSET_ID, 'queued');
      expect(mocks.deletePendingVideoImport).not.toHaveBeenCalled();
      expect(mocks.deleteVideoObject).not.toHaveBeenCalled();
    });

    it('queues the rest of a video its encode already made active', async () => {
      storedAsset = pendingAsset({ storageKey: `${ASSET_ID}/source.mp4`, status: 'active' });

      await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [], resumed: [ASSET_ID] });
    });

    it('queues the rest of a video whose encode failed', async () => {
      storedAsset = pendingAsset({ storageKey: `${ASSET_ID}/source.mp4`, status: 'failed' });

      await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [], resumed: [ASSET_ID] });
      expect(mocks.completeVideoUpload).toHaveBeenCalledWith(ORG_ID, 'profile-1', ASSET_ID, 'queued');
    });

    it('queues its processing when the profile that requested it is gone', async () => {
      storedAsset = pendingAsset({ storageKey: `${ASSET_ID}/source.mp4`, createdByProfileId: null });

      await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [], resumed: [ASSET_ID] });
      expect(mocks.completeVideoUpload).toHaveBeenCalledWith(ORG_ID, null, ASSET_ID, 'queued');
    });

    it('leaves the rest for the next sweep once its time is up', async () => {
      mocks.listStaleVideoImports.mockResolvedValue([...stale, { ...stale[0], id: 'asset-2' }]);
      const startedAt = Date.now();
      const clock = vi.spyOn(Date, 'now').mockReturnValue(startedAt);
      mocks.completeVideoUpload.mockImplementation(async () => {
        clock.mockReturnValue(startedAt + VIDEO_IMPORT_REAP_BUDGET_MS);

        return { unacceptedStages: [] };
      });

      const result = await reapStaleVideoImports(now);
      clock.mockRestore();

      expect(result).toEqual({ removed: [], resumed: [ASSET_ID] });
    });

    it('keeps it for the next sweep when processing still cannot be queued', async () => {
      mocks.completeVideoUpload.mockResolvedValue({ unacceptedStages: ['media'] });

      await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [], resumed: [] });
      expect(mocks.deleteVideoObject).not.toHaveBeenCalled();
    });

    it('carries on with the other imports when resuming one fails', async () => {
      mocks.listStaleVideoImports.mockResolvedValue([...stale, { ...stale[0], id: 'asset-2' }]);
      mocks.completeVideoUpload.mockRejectedValueOnce(new Error('database busy'));
      vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);

      await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [], resumed: ['asset-2'] });
    });

    it('moves on to the next import when queueing its processing never answers', async () => {
      mocks.listStaleVideoImports.mockResolvedValue([...stale, { ...stale[0], id: 'asset-2' }]);
      mocks.completeVideoUpload.mockReturnValueOnce(new Promise(() => undefined));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.useFakeTimers();

      try {
        const sweep = reapStaleVideoImports(now);
        await vi.advanceTimersByTimeAsync(15_000);

        await expect(sweep).resolves.toEqual({ removed: [], resumed: ['asset-2'] });
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('keeps an import for the next sweep when the queue never answers whether its job is live', async () => {
    mocks.listStaleVideoImports.mockResolvedValue([
      { id: 'asset-a', organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:00.000Z' },
      { id: 'asset-b', organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:01.000Z' }
    ]);
    mocks.isVideoImportJobLive.mockReturnValueOnce(new Promise(() => undefined));
    mocks.deletePendingVideoImport.mockResolvedValue(pendingAsset());
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.useFakeTimers();

    try {
      const sweep = reapStaleVideoImports(now);
      await vi.advanceTimersByTimeAsync(5_000);

      await expect(sweep).resolves.toEqual({ removed: ['asset-b'], resumed: [] });
    } finally {
      vi.useRealTimers();
    }

    expect(mocks.deletePendingVideoImport.mock.calls.map(([assetId]) => assetId)).toEqual(['asset-b']);
  });

  it('keeps an import whose job is still queued or running, however old', async () => {
    mocks.listStaleVideoImports.mockResolvedValue([
      { id: 'asset-a', organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:00.000Z' }
    ]);
    mocks.isVideoImportJobLive.mockResolvedValue(true);

    await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [], resumed: [] });
    expect(mocks.deletePendingVideoImport).not.toHaveBeenCalled();
  });

  it('keeps an import another request requeued after the sweep read it', async () => {
    mocks.listStaleVideoImports.mockResolvedValue([
      { id: 'asset-a', organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:00.000Z' }
    ]);
    const updatedAt = new Date().toISOString();
    mocks.getAssetById.mockResolvedValue(pendingAsset({ updatedAt }));

    await expect(reapStaleVideoImports(now)).resolves.toEqual({ removed: [], resumed: [] });
    expect(mocks.isVideoImportJobLive).not.toHaveBeenCalled();
    expect(mocks.deletePendingVideoImport).not.toHaveBeenCalled();
  });

  it('pages past live imports to reach an orphan within its bounded work', async () => {
    mocks.listStaleVideoImports
      .mockResolvedValueOnce([{ id: 'live-a', organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:00.000Z' }])
      .mockResolvedValueOnce([{ id: 'orphan-b', organizationId: ORG_ID, updatedAt: '2026-12-15T01:00:00.000Z' }])
      .mockResolvedValueOnce([]);
    mocks.isVideoImportJobLive.mockImplementation(async (assetId: string) => assetId === 'live-a');
    mocks.getAssetById.mockImplementation(async (assetId: string) =>
      pendingAsset({ id: assetId, updatedAt: '2026-12-15T00:00:00.000Z' })
    );
    mocks.deletePendingVideoImport.mockResolvedValue(pendingAsset());

    await expect(reapStaleVideoImports(now, 1, 3)).resolves.toEqual({ removed: ['orphan-b'], resumed: [] });
    expect(mocks.listStaleVideoImports).toHaveBeenNthCalledWith(1, cutoffIso, 1);
    expect(mocks.listStaleVideoImports).toHaveBeenNthCalledWith(2, cutoffIso, 1, {
      updatedAt: '2026-12-15T00:00:00.000Z',
      id: 'live-a'
    });
  });

  it('stops after its page budget without reading the rest', async () => {
    mocks.listStaleVideoImports.mockResolvedValue([
      { id: 'live-a', organizationId: ORG_ID, updatedAt: '2026-12-15T00:00:00.000Z' }
    ]);
    mocks.isVideoImportJobLive.mockResolvedValue(true);

    await expect(reapStaleVideoImports(now, 1, 2)).resolves.toEqual({ removed: [], resumed: [] });
    expect(mocks.listStaleVideoImports).toHaveBeenCalledTimes(2);
  });
});

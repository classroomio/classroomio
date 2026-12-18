import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAssetById: vi.fn(),
  markAssetUploadComplete: vi.fn(),
  removeAssetMetadataKey: vi.fn(),
  setAssetHlsStatus: vi.fn(),
  listLatestMediaJobsByAsset: vi.fn(),
  headVideoObject: vi.fn(),
  deleteVideoObject: vi.fn(),
  startMediaJob: vi.fn(),
  enqueueHlsEncode: vi.fn(),
  isRedisConfigured: vi.fn(),
  isMediaJobAdmissionPending: vi.fn(),
  enqueueMediaPostProcessingForAsset: vi.fn(),
  createAsset: vi.fn(),
  createHlsAssetPlaceholder: vi.fn(),
  deleteAsset: vi.fn(),
  generateTypedDocumentUploadPresignedUrl: vi.fn(),
  generateVideoUploadPresignedUrl: vi.fn()
}));

vi.mock('@cio/db/queries/assets', () => ({
  getAssetById: mocks.getAssetById,
  markAssetUploadComplete: mocks.markAssetUploadComplete,
  removeAssetMetadataKey: mocks.removeAssetMetadataKey,
  setAssetHlsStatus: mocks.setAssetHlsStatus,
  createAsset: mocks.createAsset,
  createHlsAssetPlaceholder: mocks.createHlsAssetPlaceholder,
  deleteAsset: mocks.deleteAsset
}));

vi.mock('@cio/db/queries', () => ({
  listLatestMediaJobsByAsset: mocks.listLatestMediaJobsByAsset
}));

vi.mock('@cio/core/utils/s3', () => ({
  headVideoObject: mocks.headVideoObject,
  deleteVideoObject: mocks.deleteVideoObject,
  generateTypedDocumentUploadPresignedUrl: mocks.generateTypedDocumentUploadPresignedUrl,
  generateVideoUploadPresignedUrl: mocks.generateVideoUploadPresignedUrl
}));

vi.mock('@cio/core/services/jobs/media-jobs', () => ({
  startMediaJob: mocks.startMediaJob,
  isStaleUnsubmittedPipelineJob: () => false
}));

vi.mock('@cio/core/services/assets/assets', () => ({
  enqueueMediaPostProcessingForAsset: mocks.enqueueMediaPostProcessingForAsset
}));

vi.mock('@cio/jobs', () => ({
  enqueueHlsEncode: mocks.enqueueHlsEncode,
  isRedisConfigured: mocks.isRedisConfigured,
  isMediaJobAdmissionPending: mocks.isMediaJobAdmissionPending
}));

vi.mock('@api/constants/upload', () => ({
  MAX_FILE_SIZE: 800 * 1024 * 1024,
  MAX_DOCUMENT_SIZE: 5 * 1024 * 1024
}));

vi.mock('@cio/core/config/upload-limits', () => ({
  getUploadLimits: () => ({ videoBytes: 800 * 1024 * 1024, documentBytes: 5 * 1024 * 1024 })
}));

import { resolveLessonVideos } from '@api/services/v1/lessons/videos';
import { completePublicApiVideoUploadService } from '@api/services/v1/media/assets';
import { completeVideoUpload } from '@cio/core/services/assets/video-upload';

const ORG_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const ACTOR_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';
const ASSET_ID = '9c858901-8a57-4791-81fe-4c455b099bc9';
const SOURCE_KEY = `${ASSET_ID}/source.mp4`;

const uploadVideo = [{ type: 'upload' as const, assetId: ASSET_ID }];

function headOnlyMp4(byteSize: number) {
  mocks.headVideoObject.mockImplementation(async (key: string) =>
    key === SOURCE_KEY ? { exists: true, byteSize } : { exists: false, byteSize: 0 }
  );
}

describe('resolveLessonVideos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAssetById.mockResolvedValue({ id: ASSET_ID, kind: 'video', provider: 'upload', storageKey: null });
    mocks.markAssetUploadComplete.mockResolvedValue({ id: ASSET_ID, storageKey: SOURCE_KEY });
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.isMediaJobAdmissionPending.mockResolvedValue(false);
    mocks.setAssetHlsStatus.mockResolvedValue(undefined);
    mocks.deleteVideoObject.mockResolvedValue(undefined);
    mocks.startMediaJob.mockResolvedValue({ id: 'job-1' });
    mocks.enqueueMediaPostProcessingForAsset.mockResolvedValue(true);
    mocks.enqueueHlsEncode.mockResolvedValue(undefined);
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([{ id: 'job-1', kind: 'pipeline' }]);
    headOnlyMp4(10 * 1024 * 1024);
  });

  it('passes an external video straight through without touching storage', async () => {
    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, [
      { type: 'youtube', link: 'https://youtube.com/watch?v=abc' }
    ]);

    expect(resolved).toEqual([{ type: 'youtube', link: 'https://youtube.com/watch?v=abc' }]);
    expect(mocks.headVideoObject).not.toHaveBeenCalled();
  });

  it('completes an upload and queues both the media pipeline and the encode', async () => {
    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved).toEqual([{ type: 'upload', link: '', key: SOURCE_KEY, assetId: ASSET_ID }]);
    expect(mocks.markAssetUploadComplete).toHaveBeenCalledWith(ASSET_ID, ORG_ID, SOURCE_KEY);
    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledOnce();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledOnce();
  });

  it('rejects an object whose real size exceeds the limit, and deletes it', async () => {
    headOnlyMp4(900 * 1024 * 1024);

    await expect(resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo)).rejects.toMatchObject({ statusCode: 413 });
    expect(mocks.deleteVideoObject).toHaveBeenCalledWith(SOURCE_KEY);
    expect(mocks.markAssetUploadComplete).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('reuses the winner rather than failing when a concurrent attach completed first', async () => {
    mocks.markAssetUploadComplete.mockResolvedValue(null);
    mocks.getAssetById
      .mockResolvedValueOnce({ id: ASSET_ID, kind: 'video', provider: 'upload', storageKey: null })
      .mockResolvedValueOnce({ id: ASSET_ID, kind: 'video', provider: 'upload', storageKey: SOURCE_KEY });

    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved).toEqual([{ type: 'upload', link: '', key: SOURCE_KEY, assetId: ASSET_ID }]);
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('retries post-upload work when the concurrent winner itself was never queued', async () => {
    mocks.markAssetUploadComplete.mockResolvedValue(null);
    mocks.getAssetById
      .mockResolvedValueOnce({ id: ASSET_ID, kind: 'video', provider: 'upload', storageKey: null })
      .mockResolvedValueOnce({ id: ASSET_ID, kind: 'video', provider: 'upload', storageKey: SOURCE_KEY });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);

    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved).toEqual([{ type: 'upload', link: '', key: SOURCE_KEY, assetId: ASSET_ID }]);
    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledOnce();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledOnce();
  });

  it('conflicts when the completion is lost and no key turns up', async () => {
    mocks.markAssetUploadComplete.mockResolvedValue(null);

    await expect(resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('reuses an asset an earlier attach already completed', async () => {
    mocks.getAssetById.mockResolvedValue({
      id: ASSET_ID,
      kind: 'video',
      provider: 'upload',
      storageKey: SOURCE_KEY
    });

    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved).toEqual([{ type: 'upload', link: '', key: SOURCE_KEY, assetId: ASSET_ID }]);
    expect(mocks.headVideoObject).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('retries post-upload work when the only existing media_job is thumbnail-only', async () => {
    mocks.getAssetById.mockResolvedValue({
      id: ASSET_ID,
      kind: 'video',
      provider: 'upload',
      storageKey: SOURCE_KEY
    });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([
      { id: 'job-thumb', kind: 'thumbnail', stage: 'thumbnailing', status: 'running' }
    ]);

    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved).toEqual([{ type: 'upload', link: '', key: SOURCE_KEY, assetId: ASSET_ID }]);
    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledOnce();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledOnce();
  });

  it('retries post-upload work when the only existing media_job is transcription-only', async () => {
    mocks.getAssetById.mockResolvedValue({
      id: ASSET_ID,
      kind: 'video',
      provider: 'upload',
      storageKey: SOURCE_KEY
    });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([{ id: 'job-tx', kind: 'transcription', status: 'completed' }]);

    await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledOnce();
  });

  it('retries post-upload work on a completed asset that no media_job was ever created for', async () => {
    mocks.getAssetById.mockResolvedValue({
      id: ASSET_ID,
      kind: 'video',
      provider: 'upload',
      storageKey: SOURCE_KEY
    });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);

    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved).toEqual([{ type: 'upload', link: '', key: SOURCE_KEY, assetId: ASSET_ID }]);
    expect(mocks.headVideoObject).not.toHaveBeenCalled();
    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledOnce();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledOnce();
  });

  it('attaches an upload whose processing is waiting for its turn', async () => {
    mocks.getAssetById.mockResolvedValue({
      id: ASSET_ID,
      kind: 'video',
      provider: 'upload',
      storageKey: SOURCE_KEY
    });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);
    mocks.isMediaJobAdmissionPending.mockResolvedValue(true);

    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved[0].key).toBe(SOURCE_KEY);
    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('tells the caller to upload the bytes when no object exists', async () => {
    mocks.headVideoObject.mockResolvedValue({ exists: false, byteSize: 0 });

    await expect(resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('ignores a zero-byte object rather than treating the upload as landed', async () => {
    headOnlyMp4(0);

    await expect(resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('refuses an asset from another organization', async () => {
    mocks.getAssetById.mockResolvedValue(null);

    await expect(resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('refuses an asset that is not an uploaded video', async () => {
    mocks.getAssetById.mockResolvedValue({ id: ASSET_ID, kind: 'image', provider: 'upload', storageKey: null });

    await expect(resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('keeps the encode retryable when queueing it throws, without failing the attach', async () => {
    mocks.enqueueHlsEncode.mockRejectedValue(new Error('redis down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved[0].key).toBe(SOURCE_KEY);
    expect(mocks.setAssetHlsStatus).not.toHaveBeenCalled();
  });

  it('skips queueing entirely when Redis is not configured', async () => {
    mocks.isRedisConfigured.mockReturnValue(false);

    const resolved = await resolveLessonVideos(ORG_ID, ACTOR_ID, uploadVideo);

    expect(resolved[0].key).toBe(SOURCE_KEY);
    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });
});

const MOV_SOURCE_KEY = `${ASSET_ID}/source.mov`;

const reserved = {
  id: ASSET_ID,
  kind: 'video',
  provider: 'upload',
  storageKey: null,
  status: 'processing',
  hlsStatus: 'none'
};
const completed = { ...reserved, storageKey: MOV_SOURCE_KEY, hlsStatus: 'pending' };

describe('completePublicApiVideoUploadService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.isMediaJobAdmissionPending.mockResolvedValue(false);
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([{ id: 'job-1', kind: 'pipeline' }]);
    mocks.enqueueMediaPostProcessingForAsset.mockResolvedValue(true);
    mocks.enqueueHlsEncode.mockResolvedValue(undefined);
    mocks.markAssetUploadComplete.mockResolvedValue(completed);
    mocks.headVideoObject.mockImplementation(async (key: string) =>
      key === MOV_SOURCE_KEY ? { exists: true, byteSize: 4096 } : { exists: false, byteSize: 0 }
    );
  });

  it('completes an upload no lesson uses and queues the media pipeline and the encode', async () => {
    mocks.getAssetById.mockResolvedValueOnce(reserved).mockResolvedValueOnce(completed);

    const result = await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(result).toEqual({ assetId: ASSET_ID, status: 'processing', hlsStatus: 'pending' });
    expect(mocks.markAssetUploadComplete).toHaveBeenCalledWith(ASSET_ID, ORG_ID, MOV_SOURCE_KEY);
    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      assetId: ASSET_ID,
      storageKey: MOV_SOURCE_KEY,
      triggeredByProfileId: ACTOR_ID
    });
    expect(mocks.startMediaJob).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: ASSET_ID, storageKey: MOV_SOURCE_KEY })
    );
  });

  it('returns the current state without queueing again when the upload was already completed', async () => {
    const encoded = { ...completed, status: 'active', hlsStatus: 'ready' };
    mocks.getAssetById.mockResolvedValue(encoded);

    const result = await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(result).toEqual({ assetId: ASSET_ID, status: 'active', hlsStatus: 'ready' });
    expect(mocks.markAssetUploadComplete).not.toHaveBeenCalled();
    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('asks for the bytes when nothing was uploaded', async () => {
    mocks.getAssetById.mockResolvedValue(reserved);
    mocks.headVideoObject.mockResolvedValue({ exists: false, byteSize: 0 });

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 409
    });
    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
  });

  it('says a video is still importing rather than asking for its bytes', async () => {
    mocks.getAssetById.mockResolvedValue({ ...reserved, metadata: { import: { state: 'downloading' } } });
    mocks.headVideoObject.mockResolvedValue({ exists: false, byteSize: 0 });

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('still being imported')
    });
  });

  it('does not adopt a still-importing object the worker has not recorded yet', async () => {
    mocks.getAssetById.mockResolvedValue({ ...reserved, metadata: { import: { state: 'downloading' } } });
    mocks.headVideoObject.mockResolvedValue({ exists: true, byteSize: 4096 });

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('still being imported')
    });
    expect(mocks.markAssetUploadComplete).not.toHaveBeenCalled();
    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('does not queue a second time while the first is waiting for its turn', async () => {
    mocks.getAssetById.mockResolvedValue(completed);
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);
    mocks.isMediaJobAdmissionPending.mockResolvedValue(true);

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(mocks.isMediaJobAdmissionPending).toHaveBeenCalledWith(ASSET_ID, 'pipeline');
    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
  });

  it('queues an encode that was cut off after the media job was created', async () => {
    mocks.getAssetById.mockResolvedValue(completed);
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([{ id: 'job-1', kind: 'pipeline' }]);

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledWith(expect.objectContaining({ assetId: ASSET_ID }));
  });

  it('queues an encode left unstarted for an imported video that already has a media job', async () => {
    mocks.getAssetById.mockResolvedValue({ ...completed, hlsStatus: 'none' });

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledWith(expect.objectContaining({ assetId: ASSET_ID }));
  });

  it('checks for a waiting admission before the media job it becomes', async () => {
    mocks.getAssetById.mockResolvedValue(completed);

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    const [waitingCheck] = mocks.isMediaJobAdmissionPending.mock.invocationCallOrder;
    const [jobCheck] = mocks.listLatestMediaJobsByAsset.mock.invocationCallOrder;
    expect(waitingCheck).toBeLessThan(jobCheck);
  });

  it('queues processing that an earlier completion never did', async () => {
    mocks.getAssetById.mockResolvedValue(completed);
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledOnce();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledOnce();
  });

  it('ends an import once its processing is queued, so the stale sweep leaves the video alone', async () => {
    mocks.getAssetById.mockResolvedValue({ ...completed, metadata: { import: { state: 'downloading' } } });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(mocks.removeAssetMetadataKey).toHaveBeenCalledWith(ASSET_ID, ORG_ID, 'import');
  });

  it('queues the media job like any other when the profile that requested the video is gone', async () => {
    mocks.getAssetById.mockResolvedValue({ ...completed, metadata: { import: { state: 'downloading' } } });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);

    const result = await completeVideoUpload(ORG_ID, null, ASSET_ID, 'queued');

    expect(result.unacceptedStages).toEqual([]);
    expect(mocks.startMediaJob).not.toHaveBeenCalled();
    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: ASSET_ID, storageKey: MOV_SOURCE_KEY, triggeredByProfileId: null })
    );
  });

  it('keeps an import recoverable while its media job was created but never submitted', async () => {
    const unsubmittedJob = {
      id: 'job-1',
      kind: 'pipeline',
      status: 'queued',
      rootJobId: null,
      updatedAt: new Date().toISOString()
    };
    mocks.getAssetById.mockResolvedValue({ ...completed, metadata: { import: { state: 'downloading' } } });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([unsubmittedJob]);

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);
    expect(mocks.removeAssetMetadataKey).not.toHaveBeenCalled();

    mocks.listLatestMediaJobsByAsset.mockResolvedValue([{ ...unsubmittedJob, rootJobId: 'flow-1' }]);

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);
    expect(mocks.removeAssetMetadataKey).toHaveBeenCalledWith(ASSET_ID, ORG_ID, 'import');
  });

  it('keeps an import unfinished while a stage still could not be queued', async () => {
    mocks.getAssetById.mockResolvedValue({ ...completed, metadata: { import: { state: 'downloading' } } });
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);
    mocks.enqueueMediaPostProcessingForAsset.mockResolvedValue(false);

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      code: 'MEDIA_PROCESSING_NOT_QUEUED'
    });
    expect(mocks.removeAssetMetadataKey).not.toHaveBeenCalled();
  });

  it('refuses an asset outside the organization', async () => {
    mocks.getAssetById.mockResolvedValue(null);

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 404
    });
  });

  it('refuses an asset that is not an uploaded video', async () => {
    mocks.getAssetById.mockResolvedValue({ ...reserved, kind: 'document' });

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 400
    });
  });

  it('reports media processing that could not be queued and keeps the upload recorded for a retry', async () => {
    mocks.getAssetById.mockResolvedValueOnce(reserved).mockResolvedValueOnce(completed);
    mocks.enqueueMediaPostProcessingForAsset.mockResolvedValue(false);

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 503,
      code: 'MEDIA_PROCESSING_NOT_QUEUED',
      message: expect.stringContaining('media processing')
    });
    expect(mocks.markAssetUploadComplete).toHaveBeenCalledWith(ASSET_ID, ORG_ID, MOV_SOURCE_KEY);
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledOnce();
  });

  it('reports both stages when Redis is not configured, keeping the upload recorded', async () => {
    mocks.getAssetById.mockReset();
    mocks.getAssetById.mockResolvedValueOnce(reserved).mockResolvedValueOnce(completed);
    mocks.isRedisConfigured.mockReturnValue(false);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 503,
      code: 'MEDIA_PROCESSING_NOT_QUEUED',
      message: expect.stringContaining('media processing and adaptive-bitrate encoding')
    });
    expect(mocks.markAssetUploadComplete).toHaveBeenCalledWith(ASSET_ID, ORG_ID, MOV_SOURCE_KEY);
    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('reports an encode that still needs queuing when Redis is not configured', async () => {
    mocks.getAssetById.mockResolvedValue(completed);
    mocks.isRedisConfigured.mockReturnValue(false);

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 503,
      code: 'MEDIA_PROCESSING_NOT_QUEUED',
      message: expect.stringContaining('adaptive-bitrate encoding')
    });
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('reports an encode that could not be queued and retries it on the next completion', async () => {
    mocks.getAssetById.mockResolvedValue(completed);
    mocks.enqueueHlsEncode.mockRejectedValueOnce(new Error('redis down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).rejects.toMatchObject({
      statusCode: 503,
      code: 'MEDIA_PROCESSING_NOT_QUEUED',
      message: expect.stringContaining('adaptive-bitrate encoding')
    });

    await expect(completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID)).resolves.toEqual({
      assetId: ASSET_ID,
      status: 'processing',
      hlsStatus: 'pending'
    });
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledTimes(2);
  });

  it('does not treat a failed enqueue attempt as accepted media work', async () => {
    const ready = { ...completed, status: 'active', hlsStatus: 'ready' };
    mocks.getAssetById.mockResolvedValue(ready);
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([
      { id: 'job-1', kind: 'pipeline', status: 'failed', error: { code: 'ENQUEUE_FAILED' } }
    ]);

    await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledOnce();
    expect(mocks.enqueueHlsEncode).not.toHaveBeenCalled();
  });

  it('requires an automation actor', async () => {
    await expect(completePublicApiVideoUploadService(ORG_ID, null, ASSET_ID)).rejects.toMatchObject({
      statusCode: 401
    });
    expect(mocks.getAssetById).not.toHaveBeenCalled();
  });
});

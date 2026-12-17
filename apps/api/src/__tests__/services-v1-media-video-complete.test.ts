import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAssetById: vi.fn(),
  markAssetUploadComplete: vi.fn(),
  setAssetHlsStatus: vi.fn(),
  createAsset: vi.fn(),
  createHlsAssetPlaceholder: vi.fn(),
  deleteAsset: vi.fn(),
  listLatestMediaJobsByAsset: vi.fn(),
  headVideoObject: vi.fn(),
  deleteVideoObject: vi.fn(),
  startMediaJob: vi.fn(),
  enqueueHlsEncode: vi.fn(),
  isRedisConfigured: vi.fn(),
  isMediaJobAdmissionPending: vi.fn(),
  enqueueMediaPostProcessingForAsset: vi.fn()
}));

vi.mock('@cio/db/queries/assets', () => ({
  getAssetById: mocks.getAssetById,
  markAssetUploadComplete: mocks.markAssetUploadComplete,
  setAssetHlsStatus: mocks.setAssetHlsStatus,
  createAsset: mocks.createAsset,
  createHlsAssetPlaceholder: mocks.createHlsAssetPlaceholder,
  deleteAsset: mocks.deleteAsset
}));

vi.mock('@cio/db/queries', () => ({ listLatestMediaJobsByAsset: mocks.listLatestMediaJobsByAsset }));

vi.mock('@cio/core/utils/s3', () => ({
  headVideoObject: mocks.headVideoObject,
  deleteVideoObject: mocks.deleteVideoObject,
  generateTypedDocumentUploadPresignedUrl: vi.fn(),
  generateVideoUploadPresignedUrl: vi.fn()
}));

vi.mock('@cio/core/services/jobs/media-jobs', () => ({ startMediaJob: mocks.startMediaJob }));

vi.mock('@cio/core/services/assets/assets', () => ({
  enqueueMediaPostProcessingForAsset: mocks.enqueueMediaPostProcessingForAsset
}));

vi.mock('@cio/jobs', () => ({
  enqueueHlsEncode: mocks.enqueueHlsEncode,
  isRedisConfigured: mocks.isRedisConfigured,
  isMediaJobAdmissionPending: mocks.isMediaJobAdmissionPending
}));

vi.mock('@api/constants/upload', () => ({ MAX_FILE_SIZE: 800 * 1024 * 1024, MAX_DOCUMENT_SIZE: 5 * 1024 * 1024 }));

vi.mock('@cio/core/config/upload-limits', () => ({
  getUploadLimits: () => ({ videoBytes: 800 * 1024 * 1024, documentBytes: 5 * 1024 * 1024 })
}));

import { completePublicApiVideoUploadService } from '@api/services/v1/media/assets';

const ORG_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const ACTOR_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';
const ASSET_ID = '9c858901-8a57-4791-81fe-4c455b099bc9';
const SOURCE_KEY = `${ASSET_ID}/source.mov`;

const reserved = {
  id: ASSET_ID,
  kind: 'video',
  provider: 'upload',
  storageKey: null,
  status: 'processing',
  hlsStatus: 'none'
};
const completed = { ...reserved, storageKey: SOURCE_KEY, hlsStatus: 'pending' };

describe('completePublicApiVideoUploadService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.isMediaJobAdmissionPending.mockResolvedValue(false);
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([{ id: 'job-1' }]);
    mocks.enqueueMediaPostProcessingForAsset.mockResolvedValue(true);
    mocks.enqueueHlsEncode.mockResolvedValue(undefined);
    mocks.markAssetUploadComplete.mockResolvedValue(completed);
    mocks.headVideoObject.mockImplementation(async (key: string) =>
      key === SOURCE_KEY ? { exists: true, byteSize: 4096 } : { exists: false, byteSize: 0 }
    );
  });

  it('completes an upload no lesson uses and queues the media pipeline and the encode', async () => {
    mocks.getAssetById.mockResolvedValueOnce(reserved).mockResolvedValueOnce(completed);

    const result = await completePublicApiVideoUploadService(ORG_ID, ACTOR_ID, ASSET_ID);

    expect(result).toEqual({ assetId: ASSET_ID, status: 'processing', hlsStatus: 'pending' });
    expect(mocks.markAssetUploadComplete).toHaveBeenCalledWith(ASSET_ID, ORG_ID, SOURCE_KEY);
    expect(mocks.enqueueMediaPostProcessingForAsset).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      assetId: ASSET_ID,
      storageKey: SOURCE_KEY,
      triggeredByProfileId: ACTOR_ID
    });
    expect(mocks.startMediaJob).not.toHaveBeenCalled();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: ASSET_ID, storageKey: SOURCE_KEY })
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

    expect(mocks.enqueueMediaPostProcessingForAsset).not.toHaveBeenCalled();
  });

  it('queues an encode that was cut off after the media job was created', async () => {
    mocks.getAssetById.mockResolvedValue(completed);
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([{ id: 'job-1' }]);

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
    expect(mocks.markAssetUploadComplete).toHaveBeenCalledWith(ASSET_ID, ORG_ID, SOURCE_KEY);
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledOnce();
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
      { id: 'job-1', status: 'failed', error: { code: 'ENQUEUE_FAILED' } }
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

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createPackage: vi.fn(),
  processPackage: vi.fn(),
  getMediaJob: vi.fn(),
  uploadImage: vi.fn()
}));

vi.mock('axios', () => ({ default: { put: vi.fn() } }));
vi.mock('$env/dynamic/public', () => ({ env: {} }));
vi.mock('$features/course/api', () => ({
  packageApi: { create: mocks.createPackage, process: mocks.processPackage },
  presignApi: {}
}));
vi.mock('$features/course/components/lesson/video/hls-encoder', () => ({}));
vi.mock('$features/course/components/lesson/video/media-uploader', () => ({}));
vi.mock('$features/course/utils/scorm-utils', () => ({ packageErrorKey: vi.fn() }));
vi.mock('$features/jobs', async () => {
  const { JobPoller } = await import('$features/jobs/utils/poller');

  return { JobPoller, jobsApi: { getMediaJob: mocks.getMediaJob } };
});
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));
vi.mock('$lib/utils/services/upload', () => ({ uploadImage: mocks.uploadImage }));
vi.mock('./media-manager.svelte', () => ({ mediaApi: {} }));

import { uploadMediaFile } from './media-file-transfer';

function transferOptions(signal: AbortSignal) {
  return { signal, onProgress: vi.fn(), onProcessing: vi.fn() };
}

describe('uploadMediaFile cancellation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('stops a SCORM upload aborted while processing is being requested', async () => {
    const controller = new AbortController();
    const options = transferOptions(controller.signal);
    mocks.createPackage.mockResolvedValue({
      uploadUrl: 'https://storage.test',
      asset: { id: 'asset' },
      version: { id: 'version' }
    });
    mocks.processPackage.mockImplementation(async () => {
      controller.abort();
      return 'job';
    });

    const upload = uploadMediaFile(new File(['x'], 'course.zip'), 'scorm', options);

    await expect(upload).rejects.toMatchObject({ name: 'AbortError' });
    expect(options.onProcessing).not.toHaveBeenCalled();
    expect(mocks.getMediaJob).not.toHaveBeenCalled();
  });

  it('passes the abort signal to an image upload', async () => {
    const { signal } = new AbortController();
    const file = new File(['x'], 'photo.png', { type: 'image/png' });

    await uploadMediaFile(file, 'image', transferOptions(signal));

    expect(mocks.uploadImage).toHaveBeenCalledWith(file, signal);
  });
});

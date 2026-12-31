import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLE } from '@cio/utils/constants';

const ORG_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

const mocks = vi.hoisted(() => ({
  orgRoles: {} as Record<string, number>,
  assertStorageCapacityOrThrow: vi.fn(),
  assertVideoUploadPlan: vi.fn()
}));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
    c.set('user', { id: 'user-1' });
    c.set('orgRoles', mocks.orgRoles);
    await next();
  }
}));
vi.mock('@cio/core/utils/s3', () => ({
  generateVideoUploadPresignedUrl: vi.fn().mockResolvedValue('https://storage.example.com/video'),
  generateDocumentUploadPresignedUrl: vi.fn().mockResolvedValue('https://storage.example.com/document'),
  generateVideoDownloadPresignedUrls: vi.fn(),
  generateDocumentDownloadPresignedUrls: vi.fn()
}));
vi.mock('@cio/core/services/organization/plan-features', () => ({
  assertVideoUploadPlan: mocks.assertVideoUploadPlan
}));
vi.mock('@cio/core/services/assets/storage-limit', () => ({
  assertStorageCapacityOrThrow: mocks.assertStorageCapacityOrThrow
}));

import { generateVideoUploadPresignedUrl } from '@cio/core/utils/s3';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { Hono } from 'hono';
import { presignRouter } from '@api/routes/course/presign';

const app = new Hono().route('/', presignRouter).onError((error, c) => {
  const status = error instanceof AppError ? error.statusCode : 500;
  return c.json({ error: error.message }, status as 400 | 403 | 500);
});

function requestVideoUpload(fileSize = 10 * 1024 * 1024) {
  return presignRouter.request('/video/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'cio-org-id': ORG_ID },
    body: JSON.stringify({ fileName: 'lesson.mp4', fileType: 'video/mp4', fileSize })
  });
}

describe('presign upload storage limit', () => {
  beforeEach(() => {
    mocks.assertStorageCapacityOrThrow.mockReset().mockResolvedValue(undefined);
    mocks.assertVideoUploadPlan.mockReset().mockResolvedValue(undefined);
  });

  it('checks an admin upload against the plan storage', async () => {
    mocks.orgRoles = { [ORG_ID]: ROLE.ADMIN };

    const response = await requestVideoUpload();

    expect(response.status).toBe(200);
    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith(ORG_ID, 10 * 1024 * 1024);
  });

  it('checks a tutor upload against the plan storage', async () => {
    mocks.orgRoles = { [ORG_ID]: ROLE.TUTOR };

    await requestVideoUpload();

    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledTimes(1);
  });

  it('never blocks a student submission, which does not count toward storage', async () => {
    mocks.orgRoles = { [ORG_ID]: ROLE.STUDENT };

    const response = await requestVideoUpload();

    expect(response.status).toBe(200);
    expect(mocks.assertStorageCapacityOrThrow).not.toHaveBeenCalled();
  });

  it('rejects a team upload that omits fileSize', async () => {
    mocks.orgRoles = { [ORG_ID]: ROLE.ADMIN };

    const response = await app.request('/video/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cio-org-id': ORG_ID },
      body: JSON.stringify({ fileName: 'lesson.mp4', fileType: 'video/mp4' })
    });

    expect(response.status).toBe(400);
    expect(mocks.assertStorageCapacityOrThrow).not.toHaveBeenCalled();
  });

  it('binds the declared size into the signed URL', async () => {
    mocks.orgRoles = { [ORG_ID]: ROLE.ADMIN };

    await requestVideoUpload(1234);

    expect(generateVideoUploadPresignedUrl).toHaveBeenCalledWith(expect.any(String), 'video/mp4', 1234);
  });

  it('refuses a video upload on a plan without video upload', async () => {
    mocks.orgRoles = { [ORG_ID]: ROLE.ADMIN };
    mocks.assertVideoUploadPlan.mockRejectedValue(new AppError('upgrade', ErrorCodes.UPGRADE_REQUIRED, 403));

    const response = await app.request('/video/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cio-org-id': ORG_ID },
      body: JSON.stringify({ fileName: 'lesson.mp4', fileType: 'video/mp4', fileSize: 10 })
    });

    expect(response.status).toBe(403);
  });
});

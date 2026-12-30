import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as DrizzleModuleNamespace from '@cio/db/drizzle';

type DrizzleModule = typeof DrizzleModuleNamespace;

vi.mock('@cio/db/drizzle', async (importOriginal) => {
  const actual = await importOriginal<DrizzleModule>();

  return {
    ...actual,
    db: new Proxy(actual.db, {
      get: (target, property, receiver) =>
        property === 'transaction'
          ? async (run: (tx: unknown) => unknown) => run({})
          : Reflect.get(target, property, receiver)
    })
  };
});

vi.mock('@cio/db/queries/assets', () => ({
  AssetUsageAlreadyExistsError: class AssetUsageAlreadyExistsError extends Error {},
  assetUsageExistsForTarget: vi.fn(),
  assetLocationsReferencedElsewhere: vi.fn(),
  createAssetAndUsage: vi.fn(),
  createAssetUsage: vi.fn(),
  deleteAsset: vi.fn(),
  lockAssetForDelete: vi.fn().mockResolvedValue(true),
  deleteAssetUsage: vi.fn(),
  getAssetById: vi.fn(),
  listAssetUsagesByAsset: vi.fn()
}));

vi.mock('@cio/db/queries', () => ({
  getActivityNavInfoByIds: vi.fn(),
  getLessonNavInfoByIds: vi.fn(),
  getMediaTranscriptByAsset: vi.fn(),
  updateMediaTranscriptContent: vi.fn()
}));

vi.mock('@cio/db/queries/course', () => ({
  assetReferencedByGlobalTemplate: vi.fn()
}));

vi.mock('@cio/jobs', () => ({
  isRedisConfigured: vi.fn(() => false),
  enqueueAssetStorageCleanup: vi.fn()
}));

vi.mock('@cio/core/config/storage', () => ({
  getS3Client: vi.fn(),
  getStorageConfig: vi.fn(() => ({
    endpoint: 'https://storage.example.com',
    region: 'us-east-1',
    accessKeyId: 'test-key',
    secretAccessKey: 'test-secret',
    forcePathStyle: true,
    bucketVideos: 'videos',
    bucketDocuments: 'documents',
    bucketMedia: 'media',
    mediaPublicBaseUrl: null,
    presignUploadExpiresSeconds: 3600,
    presignDownloadExpiresSeconds: 3600
  }))
}));

import { ACTIVITY_PACKAGE_SLOT } from '@cio/utils/validation/assets';
import {
  attachAssetService,
  createAndAttachAssetService,
  deleteAssetService,
  getAssetUsageGraphService
} from '@cio/core/services/assets/assets';
import { resetActivityLearnerState } from '@cio/core/services/activity/providers';
import { assetReferencedByGlobalTemplate } from '@cio/db/queries/course';
import { getActivityNavInfoByIds, getLessonNavInfoByIds } from '@cio/db/queries';
import {
  assetLocationsReferencedElsewhere,
  assetUsageExistsForTarget,
  createAssetUsage,
  deleteAsset,
  getAssetById,
  listAssetUsagesByAsset
} from '@cio/db/queries/assets';

function usage(overrides: Record<string, unknown> = {}) {
  return {
    id: 'usage-1',
    organizationId: 'org-1',
    assetId: 'asset-1',
    targetType: 'activity',
    targetId: 'activity-1',
    slotType: ACTIVITY_PACKAGE_SLOT,
    slotKey: null,
    position: null,
    createdByProfileId: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    ...overrides
  };
}

function asset() {
  return {
    id: 'asset-1',
    organizationId: 'org-1',
    kind: 'scorm',
    provider: 'upload',
    storageKey: null,
    title: 'Package'
  };
}

describe('activity asset usage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(assetReferencedByGlobalTemplate).mockResolvedValue(false);
    vi.mocked(getAssetById).mockResolvedValue(asset() as never);
    vi.mocked(getLessonNavInfoByIds).mockResolvedValue([]);
    vi.mocked(getActivityNavInfoByIds).mockResolvedValue([]);
    vi.mocked(assetLocationsReferencedElsewhere).mockResolvedValue({ keys: new Set(), prefixes: new Set() });
  });

  it('enriches a live activity usage and drops an orphaned one', async () => {
    vi.mocked(listAssetUsagesByAsset).mockResolvedValue([
      usage(),
      usage({ id: 'usage-2', targetId: 'activity-gone' })
    ] as never);
    vi.mocked(getActivityNavInfoByIds).mockResolvedValue([
      {
        id: 'activity-1',
        courseId: 'course-1',
        activityTitle: 'Package item',
        courseTitle: 'Course',
        organizationId: 'org-1'
      }
    ]);

    const graph = await getAssetUsageGraphService('org-1', 'asset-1');

    expect(getActivityNavInfoByIds).toHaveBeenCalledWith(['activity-1', 'activity-gone']);
    expect(graph.usageCount).toBe(1);
    expect(graph.usages[0]).toMatchObject({
      targetId: 'activity-1',
      courseId: 'course-1',
      targetTitle: 'Package item',
      courseTitle: 'Course'
    });
  });

  it('refuses to delete an asset attached to a live activity', async () => {
    vi.mocked(listAssetUsagesByAsset).mockResolvedValue([usage()] as never);
    vi.mocked(getActivityNavInfoByIds).mockResolvedValue([
      {
        id: 'activity-1',
        courseId: 'course-1',
        activityTitle: 'Package item',
        courseTitle: 'Course',
        organizationId: 'org-1'
      }
    ]);

    await expect(deleteAssetService('org-1', 'asset-1')).rejects.toMatchObject({
      statusCode: 409,
      message:
        'This file is still used in the package “Package item” of the course “Course”. Remove it there first, then delete it.'
    });
    expect(deleteAsset).not.toHaveBeenCalled();
  });

  it('counts a place once however often it shows the asset, and names three places at most', async () => {
    const places = [1, 2, 3, 4, 5].map((number) => ({
      id: `activity-${number}`,
      courseId: 'course-1',
      activityTitle: `Item ${number}`,
      courseTitle: 'Course',
      organizationId: 'org-1'
    }));
    const usages = [...places, places[0]].map(({ id }, index) => usage({ id: `usage-${index}`, targetId: id }));
    vi.mocked(listAssetUsagesByAsset).mockResolvedValue(usages as never);
    vi.mocked(getActivityNavInfoByIds).mockResolvedValue(places);

    await expect(deleteAssetService('org-1', 'asset-1')).rejects.toMatchObject({
      message:
        'This file is still used in the package “Item 1” of the course “Course”, the package “Item 2” of the course “Course”, the package “Item 3” of the course “Course” and 2 more. Remove it there first, then delete it.'
    });
  });

  it('deletes an asset whose activity usage is orphaned', async () => {
    vi.mocked(listAssetUsagesByAsset).mockResolvedValue([usage()] as never);
    vi.mocked(getActivityNavInfoByIds).mockResolvedValue([]);
    vi.mocked(deleteAsset).mockResolvedValue(asset() as never);

    const deleted = await deleteAssetService('org-1', 'asset-1');

    expect(deleted).toMatchObject({ id: 'asset-1' });
  });

  it('routes package attaches through the activity service', async () => {
    const attach = {
      targetType: 'activity',
      targetId: 'activity-1',
      slotType: ACTIVITY_PACKAGE_SLOT
    } as const;

    await expect(attachAssetService('org-1', 'asset-1', 'profile-1', attach)).rejects.toMatchObject({
      statusCode: 400
    });
    await expect(
      createAndAttachAssetService('org-1', 'profile-1', {
        asset: {
          kind: 'image',
          provider: 'upload',
          storageProvider: 's3',
          storageKey: 'scorm/asset-1/original.zip',
          byteSize: 1024,
          isExternal: false
        },
        attach
      })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(assetUsageExistsForTarget).not.toHaveBeenCalled();
    expect(createAssetUsage).not.toHaveBeenCalled();
  });

  it('still attaches lesson usages through the generic path', async () => {
    vi.mocked(assetUsageExistsForTarget).mockResolvedValue(false);
    vi.mocked(createAssetUsage).mockResolvedValue(usage({ targetType: 'lesson' }) as never);

    await attachAssetService('org-1', 'asset-1', 'profile-1', {
      targetType: 'lesson',
      targetId: 'lesson-1',
      slotType: 'lesson_video'
    });

    expect(createAssetUsage).toHaveBeenCalled();
  });

  it('fans reset out to every provider', async () => {
    const txStub = {
      delete: () => ({ where: () => ({ returning: async () => [] }) })
    };
    await expect(resetActivityLearnerState(['activity-1'], 'profile-1', txStub as never)).resolves.toBe(0);
  });
});

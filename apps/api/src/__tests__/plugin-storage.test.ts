import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMocks = vi.hoisted(() => ({
  getInstallationById: vi.fn(),
  getPluginVersionById: vi.fn(),
  getPluginById: vi.fn(),
  getInstallationGrants: vi.fn(),
  getPluginCohortById: vi.fn(),
  getPluginStorageItem: vi.fn(),
  getPluginSubmissionById: vi.fn(),
  setPluginStorageItemWithAtomicQuota: vi.fn(),
  deletePluginStorageItem: vi.fn(),
  listPluginStorageByNamespace: vi.fn(),
  getPluginStorageUsageBytes: vi.fn(),
  purgeExpiredPluginStorage: vi.fn(),
  purgeInstallationStorage: vi.fn(),
  exportInstallationStorage: vi.fn(),
  verifyResourceOrganization: vi.fn()
}));

const resourceAccessMocks = vi.hoisted(() => ({
  getPluginCourseById: vi.fn(),
  getPluginLessonContent: vi.fn(),
  getPluginExerciseById: vi.fn()
}));

vi.mock('@cio/db/queries/plugin', () => dbMocks);
vi.mock('@cio/db/queries/course', () => ({ getPluginCourseById: resourceAccessMocks.getPluginCourseById }));
vi.mock('@cio/db/queries/lesson', () => ({ getPluginLessonContent: resourceAccessMocks.getPluginLessonContent }));
vi.mock('@cio/db/queries/exercise', () => ({ getPluginExerciseById: resourceAccessMocks.getPluginExerciseById }));

import {
  deleteStorageValue,
  getStorageValue,
  listStorageRecords,
  resolveStorageScope,
  setStorageValue
} from '@api/services/plugin/storage';

describe('Plugin Generic Storage Service', () => {
  const installationId = '11111111-1111-4111-8111-111111111111';
  const organizationId = '22222222-2222-4222-8222-222222222222';
  const userId = '33333333-3333-4333-8333-333333333333';

  const mockInstallation = {
    id: installationId,
    ownerType: 'organization',
    organizationId,
    pluginId: 'com.example.plugin',
    status: 'active',
    orgApprovalStatus: 'approved'
  };

  const mockPlugin = {
    id: 'com.example.plugin',
    status: 'active'
  };

  beforeEach(() => {
    vi.clearAllMocks();
    dbMocks.getInstallationById.mockResolvedValue({ ...mockInstallation });
    dbMocks.getPluginById.mockResolvedValue({ ...mockPlugin });
    dbMocks.getPluginVersionById.mockResolvedValue({
      reviewStatus: 'approved',
      manifest: {
        manifestVersion: 1,
        id: 'com.example.plugin',
        name: 'Example plugin',
        version: '1.0.0',
        description: 'Plugin storage tests',
        publisher: 'classroomio',
        license: 'MIT',
        engines: { classroomio: '>=2.0.0', pluginApi: '2026-10-08' },
        runtime: { ui: { entrypoints: { settings: { renderMode: 'custom', resource: 'dist/settings.html' } } } },
        permissions: { required: ['plugin.storage:read', 'plugin.storage:write'] },
        contributes: { pages: [{ id: 'settings', entrypoint: 'settings', title: 'Settings' }] },
        dataPolicy: {
          storesCustomerData: true,
          retentionAfterUninstallDays: 0,
          privacyPolicyUrl: 'https://classroomio.com/privacy'
        },
        storage: {
          documents: ['announcement', 'config', 'default', 'templates'].flatMap((namespace) =>
            ['organization', 'user', 'resource'].map((scope) => ({
              namespace,
              scope,
              schemaVersion: 1,
              schema: { type: 'object', additionalProperties: true }
            }))
          )
        }
      }
    });
    dbMocks.getInstallationGrants.mockResolvedValue([
      { scope: 'plugin.storage:read' },
      { scope: 'plugin.storage:write' }
    ]);
    dbMocks.verifyResourceOrganization.mockResolvedValue(true);
  });

  it('resolves storage scopes correctly', () => {
    expect(resolveStorageScope('user', userId, organizationId)).toEqual({
      scopeType: 'user',
      scopeId: userId,
      resourceType: ''
    });
    expect(resolveStorageScope('organization', userId, organizationId)).toEqual({
      scopeType: 'organization',
      scopeId: organizationId,
      resourceType: ''
    });
    expect(resolveStorageScope(undefined, userId, organizationId)).toEqual({
      scopeType: 'organization',
      scopeId: organizationId,
      resourceType: ''
    });
  });

  it('rejects access if installation is inactive or unapproved', async () => {
    dbMocks.getInstallationById.mockResolvedValueOnce({
      ...mockInstallation,
      status: 'disabled'
    });

    await expect(getStorageValue(installationId, organizationId, userId, 'config', 'settings')).rejects.toThrow(
      'Plugin installation is not active'
    );

    dbMocks.getInstallationById.mockResolvedValueOnce({
      ...mockInstallation,
      orgApprovalStatus: 'pending'
    });

    await expect(getStorageValue(installationId, organizationId, userId, 'config', 'settings')).rejects.toThrow(
      'Plugin installation is not approved for this organization'
    );
  });

  it('rejects access if plugin lacks storage permissions', async () => {
    dbMocks.getInstallationGrants.mockResolvedValueOnce([]);

    await expect(getStorageValue(installationId, organizationId, userId, 'config', 'settings')).rejects.toThrow(
      'Plugin lacks storage read permission'
    );

    dbMocks.getInstallationGrants.mockResolvedValueOnce([]);

    await expect(
      setStorageValue(
        installationId,
        organizationId,
        userId,
        'config',
        'settings',
        { enabled: true },
        'organization',
        1
      )
    ).rejects.toThrow('Plugin lacks storage write permission');
  });

  it('rejects organization scope writes by learners (role 3)', async () => {
    await expect(
      setStorageValue(
        installationId,
        organizationId,
        userId,
        'config',
        'settings',
        { enabled: true },
        'organization',
        3
      )
    ).rejects.toThrow('Only organization admins and tutors can modify organization- or resource-scoped storage');

    await expect(
      deleteStorageValue(installationId, organizationId, userId, 'config', 'settings', 'organization', 3)
    ).rejects.toThrow('Only organization admins and tutors can modify organization- or resource-scoped storage');
  });

  it('rejects resource scope writes by learners (role 3)', async () => {
    await expect(
      setStorageValue(
        installationId,
        organizationId,
        userId,
        'config',
        'settings',
        { enabled: true },
        'resource',
        3,
        'course',
        '44444444-4444-4444-8444-444444444444'
      )
    ).rejects.toThrow('Only organization admins and tutors can modify organization- or resource-scoped storage');
  });

  it('rejects resources outside the organization', async () => {
    dbMocks.verifyResourceOrganization.mockResolvedValueOnce(false);

    await expect(
      getStorageValue(
        installationId,
        organizationId,
        userId,
        'config',
        'settings',
        'resource',
        1,
        'course',
        '44444444-4444-4444-8444-444444444444'
      )
    ).rejects.toThrow('Resource does not belong to the organization');
  });

  it('allows learners (role 3) to write user-scoped storage', async () => {
    dbMocks.setPluginStorageItemWithAtomicQuota.mockResolvedValueOnce({
      id: 'storage-1',
      installationId,
      scopeType: 'user',
      scopeId: userId,
      namespace: 'announcement',
      key: 'dismissed-1',
      value: { dismissed: true }
    });

    const result = await setStorageValue(
      installationId,
      organizationId,
      userId,
      'announcement',
      'dismissed-1',
      { dismissed: true },
      'user',
      3
    );

    expect(result).toEqual(expect.objectContaining({ id: 'storage-1', value: { dismissed: true } }));
    expect(dbMocks.setPluginStorageItemWithAtomicQuota).toHaveBeenCalledWith(
      expect.objectContaining({
        installationId,
        scopeType: 'user',
        scopeId: userId,
        namespace: 'announcement',
        key: 'dismissed-1',
        value: { dismissed: true }
      }),
      5 * 1024 * 1024,
      expect.any(Number),
      undefined
    );
  });

  it('fetches existing storage item', async () => {
    dbMocks.getPluginStorageItem.mockResolvedValueOnce({
      id: 'storage-1',
      installationId,
      scopeType: 'organization',
      scopeId: organizationId,
      namespace: 'config',
      key: 'settings',
      value: { theme: 'dark' }
    });

    const result = await getStorageValue(installationId, organizationId, userId, 'config', 'settings');
    expect(result).toEqual({ theme: 'dark' });
    expect(dbMocks.getPluginStorageItem).toHaveBeenCalledWith(
      installationId,
      'organization',
      organizationId,
      'config',
      'settings',
      ''
    );
  });

  it('returns null when item does not exist', async () => {
    dbMocks.getPluginStorageItem.mockResolvedValueOnce(null);

    const result = await getStorageValue(installationId, organizationId, userId, 'config', 'missing');
    expect(result).toBeNull();
  });

  it('stores item within size quota atomically', async () => {
    dbMocks.setPluginStorageItemWithAtomicQuota.mockResolvedValueOnce({
      id: 'storage-1',
      installationId,
      scopeType: 'organization',
      scopeId: organizationId,
      namespace: 'config',
      key: 'settings',
      value: { enabled: true }
    });

    const result = await setStorageValue(
      installationId,
      organizationId,
      userId,
      'config',
      'settings',
      { enabled: true },
      'organization',
      1
    );

    expect(result).toEqual(expect.objectContaining({ id: 'storage-1', value: { enabled: true } }));
    expect(dbMocks.setPluginStorageItemWithAtomicQuota).toHaveBeenCalledWith(
      expect.objectContaining({
        installationId,
        scopeType: 'organization',
        scopeId: organizationId,
        namespace: 'config',
        key: 'settings',
        value: { enabled: true }
      }),
      5 * 1024 * 1024,
      expect.any(Number),
      undefined
    );
  });

  it('rejects items exceeding single item size limit (256KB)', async () => {
    const hugePayload = { data: 'x'.repeat(260 * 1024) };

    await expect(
      setStorageValue(installationId, organizationId, userId, 'default', 'big', hugePayload, 'organization', 1)
    ).rejects.toThrow('Storage item exceeds maximum allowed size');
  });

  it('rejects items when atomic quota is exceeded', async () => {
    dbMocks.setPluginStorageItemWithAtomicQuota.mockRejectedValueOnce(new Error('STORAGE_QUOTA_EXCEEDED'));

    await expect(
      setStorageValue(installationId, organizationId, userId, 'default', 'item', { test: true }, 'organization', 1)
    ).rejects.toThrow('Installation storage quota exceeded');
  });

  it('deletes storage item', async () => {
    dbMocks.deletePluginStorageItem.mockResolvedValueOnce(true);

    const result = await deleteStorageValue(
      installationId,
      organizationId,
      userId,
      'config',
      'settings',
      'organization',
      1
    );
    expect(result).toEqual({ success: true, deleted: true });
    expect(dbMocks.deletePluginStorageItem).toHaveBeenCalledWith(
      installationId,
      'organization',
      organizationId,
      'config',
      'settings',
      ''
    );
  });

  it('lists records in a namespace', async () => {
    const updatedAt = new Date().toISOString();
    dbMocks.listPluginStorageByNamespace.mockResolvedValueOnce({
      items: [
        { key: 'key1', value: 'val1', version: 1, schemaVersion: 1, updatedAt },
        { key: 'key2', value: 'val2', version: 2, schemaVersion: 1, updatedAt }
      ],
      nextCursor: null
    });

    const records = await listStorageRecords(installationId, organizationId, userId, 'templates');
    expect(records).toEqual({
      items: [
        { key: 'key1', value: 'val1', version: 1, schemaVersion: 1, updatedAt },
        { key: 'key2', value: 'val2', version: 2, schemaVersion: 1, updatedAt }
      ],
      nextCursor: null
    });
  });

  it('rejects undefined storage values', async () => {
    await expect(
      setStorageValue(installationId, organizationId, userId, 'config', 'settings', undefined, 'organization', 1)
    ).rejects.toMatchObject({ code: 'INVALID_PARAMS', statusCode: 400 });
  });

  it('includes scopeId when admins list user storage with allUsers=true', async () => {
    const updatedAt = new Date().toISOString();
    dbMocks.listPluginStorageByNamespace.mockResolvedValueOnce({
      items: [{ key: 'ack', scopeId: userId, value: { acknowledged: true }, version: 1, schemaVersion: 1, updatedAt }],
      nextCursor: null
    });

    const records = await listStorageRecords(
      installationId,
      organizationId,
      userId,
      'announcement',
      'user',
      1,
      undefined,
      undefined,
      undefined,
      20,
      true
    );

    expect(records.items).toEqual([
      { key: 'ack', scopeId: userId, value: { acknowledged: true }, version: 1, schemaVersion: 1, updatedAt }
    ]);
  });

  it('denies learners from reading resource-scoped storage for inaccessible courses', async () => {
    resourceAccessMocks.getPluginCourseById.mockResolvedValueOnce(null);

    await expect(
      getStorageValue(
        installationId,
        organizationId,
        userId,
        'config',
        'settings',
        'resource',
        3,
        'course',
        '44444444-4444-4444-8444-444444444444'
      )
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 });
  });

  it('denies learners from reading resource-scoped storage for other students submissions and non-member cohorts', async () => {
    dbMocks.getPluginSubmissionById.mockResolvedValueOnce(null);
    await expect(
      getStorageValue(
        installationId,
        organizationId,
        userId,
        'config',
        'settings',
        'resource',
        3,
        'submission',
        '55555555-5555-4555-8555-555555555555'
      )
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 });

    dbMocks.getPluginCohortById.mockResolvedValueOnce(null);
    await expect(
      getStorageValue(
        installationId,
        organizationId,
        userId,
        'config',
        'settings',
        'resource',
        3,
        'cohort',
        '66666666-6666-4666-8666-666666666666'
      )
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 });
  });
});

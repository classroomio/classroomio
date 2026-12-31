import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLE } from '@cio/utils/constants';

const mocks = vi.hoisted(() => ({
  getOrganizationMemberRoleId: vi.fn(),
  listOrganizationAssetsService: vi.fn(),
  getAssetService: vi.fn(),
  updateAssetService: vi.fn(),
  deleteAssetService: vi.fn()
}));

vi.mock('@cio/db/queries/organization', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, getOrganizationMemberRoleId: mocks.getOrganizationMemberRoleId };
});

vi.mock('@cio/core/services/assets/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return {
    ...actual,
    listOrganizationAssetsService: mocks.listOrganizationAssetsService,
    getAssetService: mocks.getAssetService,
    updateAssetService: mocks.updateAssetService,
    deleteAssetService: mocks.deleteAssetService
  };
});

import {
  deletePublicApiAssetService,
  getPublicApiAssetService,
  listPublicApiAssetsService,
  updatePublicApiAssetService
} from '@api/services/v1/media/assets';

const orgId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const actorId = '3f1d6f0e-7a55-4c53-a9a3-0c1a4b0d9f10';
const assetId = 'd7efc006-e133-4aee-9944-0bce676407bc';

function asset(overrides: Record<string, unknown> = {}) {
  return {
    id: assetId,
    organizationId: orgId,
    kind: 'image',
    provider: 'upload',
    storageProvider: 's3',
    storageKey: 'private/org/key.png',
    sourceUrl: 'https://media.example.com/key.png',
    mimeType: 'image/png',
    byteSize: 1200,
    title: 'Diagram',
    description: null,
    thumbnailUrl: null,
    durationSeconds: null,
    isExternal: false,
    status: 'active',
    createdAt: '2026-01-01',
    updatedAt: null,
    ...overrides
  };
}

const listQuery = { page: 1, limit: 20 } as const;

describe('v1 library assets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.TUTOR);
    mocks.listOrganizationAssetsService.mockResolvedValue({ items: [asset()], total: 1 });
    mocks.getAssetService.mockResolvedValue(asset());
    mocks.updateAssetService.mockResolvedValue(asset({ title: 'Renamed' }));
    mocks.deleteAssetService.mockResolvedValue(asset());
  });

  it('lists the key organization assets with the filters it was given', async () => {
    const result = await listPublicApiAssetsService(orgId, actorId, { ...listQuery, kind: 'html', search: 'quiz' });

    expect(mocks.listOrganizationAssetsService).toHaveBeenCalledWith(orgId, {
      page: 1,
      limit: 20,
      kind: 'html',
      search: 'quiz',
      includeExternal: true
    });
    expect(result.pagination).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
  });

  it('never returns the storage key and only exposes a url for images and linked media', async () => {
    const [image] = (await listPublicApiAssetsService(orgId, actorId, listQuery)).items;

    expect(image).not.toHaveProperty('storageKey');
    expect(image.url).toBe('https://media.example.com/key.png');

    mocks.getAssetService.mockResolvedValue(
      asset({ kind: 'document', sourceUrl: 'https://media.example.com/doc.pdf' })
    );
    const document = await getPublicApiAssetService(orgId, actorId, { assetId });

    expect(document.url).toBeNull();
  });

  it('updates and deletes inside the key organization only', async () => {
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.ADMIN);

    await updatePublicApiAssetService(orgId, actorId, { assetId }, { title: 'Renamed' });
    await deletePublicApiAssetService(orgId, actorId, { assetId });

    expect(mocks.updateAssetService).toHaveBeenCalledWith(orgId, assetId, { title: 'Renamed' });
    expect(mocks.deleteAssetService).toHaveBeenCalledWith(orgId, assetId);
  });

  it('lets a tutor list, read and rename but not delete', async () => {
    await listPublicApiAssetsService(orgId, actorId, listQuery);
    await getPublicApiAssetService(orgId, actorId, { assetId });
    await updatePublicApiAssetService(orgId, actorId, { assetId }, { title: 'Renamed' });

    await expect(deletePublicApiAssetService(orgId, actorId, { assetId })).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.deleteAssetService).not.toHaveBeenCalled();
  });

  it.each([
    ['a student', ROLE.STUDENT],
    ['a user outside the organization', null]
  ])('refuses every operation to %s', async (_label, roleId) => {
    mocks.getOrganizationMemberRoleId.mockResolvedValue(roleId);

    await expect(listPublicApiAssetsService(orgId, actorId, listQuery)).rejects.toMatchObject({ statusCode: 403 });
    await expect(getPublicApiAssetService(orgId, actorId, { assetId })).rejects.toMatchObject({ statusCode: 403 });
    await expect(updatePublicApiAssetService(orgId, actorId, { assetId }, { title: 'x' })).rejects.toMatchObject({
      statusCode: 403
    });
    await expect(deletePublicApiAssetService(orgId, actorId, { assetId })).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.listOrganizationAssetsService).not.toHaveBeenCalled();
    expect(mocks.updateAssetService).not.toHaveBeenCalled();
    expect(mocks.deleteAssetService).not.toHaveBeenCalled();
  });

  it('refuses a key with no creator', async () => {
    await expect(listPublicApiAssetsService(orgId, null, listQuery)).rejects.toMatchObject({ statusCode: 401 });
    await expect(deletePublicApiAssetService(orgId, null, { assetId })).rejects.toMatchObject({ statusCode: 401 });
  });
});

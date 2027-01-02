import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants/roles';
import type { KbPageListRow } from '@cio/db/queries/kb';

const queries = vi.hoisted(() => ({
  getKbPageById: vi.fn(),
  listKbPageChildren: vi.fn(),
  listKbPagesLinkingTo: vi.fn(),
  listKbPagesForSidebar: vi.fn(),
  updateKbPage: vi.fn(),
  cascadeKbPagePlacement: vi.fn(),
  ensureKbSpaceSlugs: vi.fn(),
  listPublicKbPageSlugsForOrganization: vi.fn(),
  getKbPageSharePermission: vi.fn(),
  listSharePermissionsForKbPages: vi.fn(),
  isKbPageFavorited: vi.fn(),
  selectKbPageViewTotals: vi.fn(),
  getOrganizationKbSpace: vi.fn(),
  attachTagsToKbPages: vi.fn()
}));

vi.mock('@cio/db/queries/kb', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cio/db/queries/kb')>()),
  getKbPageById: queries.getKbPageById,
  listKbPageChildren: queries.listKbPageChildren,
  listKbPagesLinkingTo: queries.listKbPagesLinkingTo,
  listKbPagesForSidebar: queries.listKbPagesForSidebar,
  updateKbPage: queries.updateKbPage,
  cascadeKbPagePlacement: queries.cascadeKbPagePlacement,
  ensureKbSpaceSlugs: queries.ensureKbSpaceSlugs,
  listPublicKbPageSlugsForOrganization: queries.listPublicKbPageSlugsForOrganization,
  getKbPageSyncedFrom: vi.fn(async () => null),
  isKbPageSynced: vi.fn(async () => false)
}));

vi.mock('@cio/db/queries/kb/share', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cio/db/queries/kb/share')>()),
  getKbPageSharePermission: queries.getKbPageSharePermission,
  listSharePermissionsForKbPages: queries.listSharePermissionsForKbPages
}));

vi.mock('@cio/db/queries/kb/favorite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cio/db/queries/kb/favorite')>()),
  isKbPageFavorited: queries.isKbPageFavorited
}));

vi.mock('@cio/db/queries/marketing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cio/db/queries/marketing')>()),
  selectKbPageViewTotals: queries.selectKbPageViewTotals
}));

vi.mock('@api/services/kb/spaces', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/services/kb/spaces')>()),
  getOrganizationKbSpace: queries.getOrganizationKbSpace
}));

vi.mock('@cio/db/queries/kb/kb-page-feedback', () => ({
  getKbPageFeedbackSummary: vi.fn(async () => ({ helpful: 0, notHelpful: 0 }))
}));

vi.mock('@api/services/kb/tags', () => ({
  attachTagsToKbPages: queries.attachTagsToKbPages
}));

const { getKbPageService, listKbPagesSidebarService, updateKbPageVisibilityService } = await import(
  '@api/services/kb/kb'
);

function makeKbPage(overrides: Partial<KbPageListRow> = {}): KbPageListRow {
  return {
    id: 'kb-page-1',
    organizationId: 'org-1',
    ownerId: 'owner-1',
    title: 'Test page',
    content: '',
    plainText: '',
    origin: 'organization',
    visibility: 'team',
    slug: null,
    isPinned: false,
    isTemplate: false,
    courseId: null,
    lessonId: null,
    videoAnchors: [],
    convertedCourseId: null,
    parentId: null,
    sortOrder: 0,
    coverImageUrl: null,
    icon: null,
    spaceId: 'space-members',
    status: 'published',
    verifiedUntil: null,
    verifiedAt: null,
    verifiedBy: null,
    updatedBy: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    courseTitle: null,
    lessonTitle: null,
    ownerFullname: 'Owner',
    ownerAvatarUrl: null,
    spaceName: 'Student handbook',
    spaceIcon: null,
    spaceVisibility: 'members',
    ...overrides
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  queries.getKbPageSharePermission.mockResolvedValue(null);
  queries.listSharePermissionsForKbPages.mockResolvedValue(new Map());
  queries.isKbPageFavorited.mockResolvedValue(false);
  queries.selectKbPageViewTotals.mockResolvedValue([]);
  queries.attachTagsToKbPages.mockImplementation(async (_organizationId: string, kbPages: unknown[]) => kbPages);
  queries.listPublicKbPageSlugsForOrganization.mockResolvedValue([]);
  queries.listKbPagesLinkingTo.mockResolvedValue([]);
});

describe('getKbPageService children', () => {
  it('hides draft children of a published page from students', async () => {
    const parent = makeKbPage({ id: 'parent' });
    const publishedChild = makeKbPage({ id: 'published-child', parentId: 'parent' });
    const draftChild = makeKbPage({ id: 'draft-child', parentId: 'parent', status: 'draft', content: 'secret' });
    queries.getKbPageById.mockResolvedValue(parent);
    queries.listKbPageChildren.mockResolvedValue([publishedChild, draftChild]);

    const result = await getKbPageService('org-1', 'student-1', ROLE.STUDENT, 'parent');

    expect(result.children.map((child) => child.id)).toEqual(['published-child']);
  });

  it('keeps draft children for the team', async () => {
    const parent = makeKbPage({ id: 'parent' });
    const draftChild = makeKbPage({ id: 'draft-child', parentId: 'parent', status: 'draft' });
    queries.getKbPageById.mockResolvedValue(parent);
    queries.listKbPageChildren.mockResolvedValue([draftChild]);

    const result = await getKbPageService('org-1', 'tutor-1', ROLE.TUTOR, 'parent');

    expect(result.children.map((child) => child.id)).toEqual(['draft-child']);
  });
});

describe('listKbPagesSidebarService', () => {
  it('shows a published child of a hidden draft parent as a root', async () => {
    const draftParent = makeKbPage({ id: 'draft-parent', status: 'draft' });
    const publishedChild = makeKbPage({ id: 'published-child', parentId: 'draft-parent' });
    queries.listKbPagesForSidebar.mockResolvedValue([draftParent, publishedChild]);

    const result = await listKbPagesSidebarService('org-1', 'student-1', ROLE.STUDENT);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'published-child', parentId: null });
  });
});

describe('updateKbPageVisibilityService', () => {
  it('moves a private tree into a space as drafts and gives published pages there a slug', async () => {
    const privatePage = makeKbPage({
      id: 'root',
      ownerId: 'admin-1',
      visibility: 'private',
      spaceId: null,
      spaceVisibility: null
    });
    queries.getKbPageById.mockResolvedValue(privatePage);
    queries.getOrganizationKbSpace.mockResolvedValue({ id: 'space-anyone', visibility: 'anyone' });
    queries.updateKbPage.mockResolvedValue({ ...privatePage, status: 'draft' });

    await updateKbPageVisibilityService('org-1', 'admin-1', ROLE.ADMIN, 'root', {
      visibility: 'team',
      spaceId: 'space-anyone'
    });

    expect(queries.updateKbPage).toHaveBeenCalledWith('root', expect.objectContaining({ status: 'draft' }));
    expect(queries.cascadeKbPagePlacement).toHaveBeenCalledWith('root', {
      visibility: 'team',
      spaceId: 'space-anyone',
      status: 'draft'
    });
    expect(queries.ensureKbSpaceSlugs).toHaveBeenCalledWith('org-1', 'space-anyone');
  });

  it('keeps descendant status when moving between spaces', async () => {
    const teamPage = makeKbPage({ id: 'root', ownerId: 'admin-1', spaceId: 'space-team', spaceVisibility: 'team' });
    queries.getKbPageById.mockResolvedValue(teamPage);
    queries.getOrganizationKbSpace.mockResolvedValue({ id: 'space-anyone', visibility: 'anyone' });
    queries.updateKbPage.mockResolvedValue(teamPage);

    await updateKbPageVisibilityService('org-1', 'admin-1', ROLE.ADMIN, 'root', {
      visibility: 'team',
      spaceId: 'space-anyone'
    });

    expect(queries.cascadeKbPagePlacement).toHaveBeenCalledWith('root', {
      visibility: 'team',
      spaceId: 'space-anyone'
    });
    expect(queries.ensureKbSpaceSlugs).toHaveBeenCalledWith('org-1', 'space-anyone');
  });
});

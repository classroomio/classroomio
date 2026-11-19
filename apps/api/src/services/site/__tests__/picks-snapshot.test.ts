import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listSitePickedPublicCourses: vi.fn(),
  listSitePublicCoursesByIds: vi.fn(),
  listSiteCourseTags: vi.fn(),
  getSiteRevision: vi.fn(),
  getSiteRevisionPageContent: vi.fn(),
  listSitePages: vi.fn(),
  listOrgCourseIdsAmong: vi.fn(),
  replaceSiteBlockItems: vi.fn(),
  updateSiteChrome: vi.fn(),
  updateSiteTheme: vi.fn(),
  saveSitePageDraft: vi.fn(),
  requireSite: vi.fn(),
  requireSitePage: vi.fn()
}));

vi.mock('@cio/db/queries/site', () => ({
  listSitePickedPublicCourses: mocks.listSitePickedPublicCourses,
  listSitePublicCoursesByIds: mocks.listSitePublicCoursesByIds,
  listSiteCourseTags: mocks.listSiteCourseTags,
  countSitePublicCourses: vi.fn(),
  getSiteLiveStatCounts: vi.fn(),
  listSitePublicCourseReviews: vi.fn().mockResolvedValue([]),
  listSitePublicCourses: vi.fn().mockResolvedValue([]),
  listSitePublicCoursesBySlugs: vi.fn().mockResolvedValue([]),
  listSitePublicInstructors: vi.fn().mockResolvedValue([]),
  getSiteRevision: mocks.getSiteRevision,
  getSiteRevisionPageContent: mocks.getSiteRevisionPageContent,
  listSitePages: mocks.listSitePages,
  listSiteRevisions: vi.fn(),
  listOrgCourseIdsAmong: mocks.listOrgCourseIdsAmong,
  replaceSiteBlockItems: mocks.replaceSiteBlockItems,
  updateSiteChrome: mocks.updateSiteChrome,
  updateSiteTheme: mocks.updateSiteTheme,
  publishSite: vi.fn()
}));
vi.mock('../context', () => ({
  requireSite: mocks.requireSite,
  requireSitePage: mocks.requireSitePage,
  isSitePaidOrg: vi.fn().mockResolvedValue(true)
}));
vi.mock('../draft', async () => {
  const actual = await vi.importActual<typeof import('../draft')>('../draft');

  return { ...actual, saveSitePageDraft: mocks.saveSitePageDraft };
});
vi.mock('../checks', () => ({ runSitePublishChecks: vi.fn() }));

import type { TSitePageDocument } from '@cio/utils/validation/site';
import { resolveSiteBlockData } from '../data-blocks';
import { restoreSiteRevisionService } from '../publish';

const FIRST_COURSE = '11111111-1111-4111-8111-111111111111';
const SECOND_COURSE = '22222222-2222-4222-8222-222222222222';
const REMOVED_COURSE = '33333333-3333-4333-8333-333333333333';
const PAGE_ID = '44444444-4444-4444-8444-444444444444';

const publicCourse = (id: string, title: string) => ({
  id,
  slug: title.toLowerCase(),
  title,
  description: '',
  imageUrl: null,
  type: null,
  cost: 0,
  currency: 'USD',
  createdAt: null,
  displayOrder: null,
  lessonCount: 0
});

const pickedGridDocument = {
  version: 1 as const,
  sections: [
    {
      id: 'sec1',
      kind: 'section' as const,
      style: { background: 'none' as const, paddingY: { desktop: 'md' as const }, width: 'contained' as const },
      columns: [
        {
          id: 'col1',
          kind: 'column' as const,
          blocks: [
            {
              id: 'grid1',
              kind: 'block' as const,
              type: 'course-grid' as const,
              props: { query: { source: 'picked', sort: 'featured', limit: 6, fields: [] } }
            }
          ]
        }
      ]
    }
  ]
} as unknown as TSitePageDocument;

describe('hand-picked courses of a published page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listSiteCourseTags.mockResolvedValue([]);
  });

  it('reads the picks frozen into the snapshot, in pick order, and never the draft rows', async () => {
    mocks.listSitePublicCoursesByIds.mockResolvedValue([
      publicCourse(FIRST_COURSE, 'First'),
      publicCourse(SECOND_COURSE, 'Second')
    ]);

    const data = await resolveSiteBlockData('org-1', PAGE_ID, pickedGridDocument, {
      grid1: [SECOND_COURSE, FIRST_COURSE]
    });

    expect(mocks.listSitePickedPublicCourses).not.toHaveBeenCalled();
    expect(mocks.listSitePublicCoursesByIds).toHaveBeenCalledWith('org-1', [SECOND_COURSE, FIRST_COURSE]);
    expect(data.grid1).toMatchObject({ kind: 'courses', courses: [{ title: 'Second' }, { title: 'First' }] });
  });

  it('drops a snapshot pick that is no longer public', async () => {
    mocks.listSitePublicCoursesByIds.mockResolvedValue([publicCourse(FIRST_COURSE, 'First')]);

    const data = await resolveSiteBlockData('org-1', PAGE_ID, pickedGridDocument, {
      grid1: [REMOVED_COURSE, FIRST_COURSE]
    });

    expect(data.grid1).toMatchObject({ courses: [{ title: 'First' }] });
  });

  it('reads the live draft rows when no snapshot picks are given, as a preview does', async () => {
    mocks.listSitePickedPublicCourses.mockResolvedValue([{ ...publicCourse(FIRST_COURSE, 'First'), blockId: 'grid1' }]);

    const data = await resolveSiteBlockData('org-1', PAGE_ID, pickedGridDocument);

    expect(mocks.listSitePublicCoursesByIds).not.toHaveBeenCalled();
    expect(data.grid1).toMatchObject({ courses: [{ title: 'First' }] });
  });

  it('restores the picks a revision holds, without courses the org no longer has', async () => {
    mocks.requireSite.mockResolvedValue({ id: 'site-1' });
    mocks.requireSitePage.mockResolvedValue({ id: PAGE_ID, draftVersion: 4 });
    mocks.getSiteRevision.mockResolvedValue({
      id: 'rev-1',
      snapshot: {
        pages: [{ id: PAGE_ID }],
        chrome: { header: {}, announcement: {}, footer: {}, cookieBanner: {}, floatingContact: {}, profile: {} },
        theme: { preset: 'quartz', overrides: {} }
      }
    });
    mocks.listSitePages.mockResolvedValue([{ id: PAGE_ID }]);
    mocks.getSiteRevisionPageContent.mockResolvedValue({
      document: pickedGridDocument,
      picks: { grid1: [FIRST_COURSE, REMOVED_COURSE, SECOND_COURSE] }
    });
    mocks.listOrgCourseIdsAmong.mockResolvedValue([FIRST_COURSE, SECOND_COURSE]);
    mocks.saveSitePageDraft.mockResolvedValue({ draftVersion: 5 });

    const result = await restoreSiteRevisionService('org-1', 'user-1', 'rev-1', { pageIds: [PAGE_ID] });

    expect(result.restoredPageIds).toEqual([PAGE_ID]);
    expect(mocks.replaceSiteBlockItems).toHaveBeenCalledWith(PAGE_ID, 'grid1', [FIRST_COURSE, SECOND_COURSE]);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCourse: vi.fn(),
  isUserCourseMemberOrOrgAdmin: vi.fn(),
  getPublicCourseTreeService: vi.fn(),
  resolvePublicOrganization: vi.fn()
}));

vi.mock('@cio/core/services/course/course', () => ({ getCourse: mocks.getCourse }));
vi.mock('@cio/db/queries/group', () => ({ isUserCourseMemberOrOrgAdmin: mocks.isUserCourseMemberOrOrgAdmin }));
vi.mock('@api/services/course/public-course', () => ({ getPublicCourseTreeService: mocks.getPublicCourseTreeService }));
vi.mock('../public', () => ({ resolvePublicOrganization: mocks.resolvePublicOrganization }));

import { AppError, ErrorCodes } from '@api/utils/errors';
import { getPublicSiteCourseEnrollmentService, getPublicSiteCourseService } from '../public-course';

const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ORG_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const record = (overrides: Record<string, unknown> = {}) => ({
  id: 'course-1',
  slug: 'intro',
  title: 'Intro',
  description: 'About',
  bannerImage: 'https://cdn.example.com/b.jpg',
  type: 'LIVE_CLASS',
  currency: 'USD',
  cost: 100,
  isPublished: true,
  isTemplate: false,
  org: { id: ORG_ID, name: 'Acme', siteName: 'acme' },
  content: {
    grouped: true,
    sections: [
      {
        id: 's1',
        title: 'Basics',
        order: 0,
        items: [
          {
            id: 'l1',
            type: 'LESSON',
            title: 'Welcome',
            order: 0,
            callUrl: 'https://zoom.example/secret',
            recordingUrl: 'x'
          },
          { id: 'e1', type: 'EXERCISE', title: 'Quiz', order: 1 }
        ]
      }
    ],
    items: [{ id: 'l2', type: 'LESSON', title: 'Wrap up', order: 5 }]
  },
  metadata: {
    paymentLink: 'https://pay.example/secret',
    discount: 10,
    showDiscount: true,
    skills: ['SQL'],
    reviews: [
      { id: 1, hide: false, name: 'Bo', rating: 5, description: 'Great', created_at: 1_700_000_000_000 },
      { id: 2, hide: true, name: 'Hidden', rating: 1, description: 'Bad' }
    ],
    instructor: { name: 'Ada' }
  },
  group: { members: [{ profileId: 'secret' }] },
  attendance: [],
  ...overrides
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolvePublicOrganization.mockResolvedValue({ id: ORG_ID, name: 'Acme', avatarUrl: null });
  mocks.getPublicCourseTreeService.mockResolvedValue(null);
});

describe('getPublicSiteCourseService', () => {
  it('returns the public projection without payment links, rosters or call links', async () => {
    mocks.getCourse.mockResolvedValue(record());

    const payload = await getPublicSiteCourseService({ organizationId: ORG_ID, slug: 'intro' });
    const serialized = JSON.stringify(payload);

    expect(payload.course).toMatchObject({
      slug: 'intro',
      cost: 90,
      skills: ['SQL'],
      isSelfEnrollmentOpen: true,
      reviews: [{ name: 'Bo', rating: 5 }]
    });
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('Hidden');
  });

  it('lists section items and keeps the outline order with standalone modules', async () => {
    mocks.getCourse.mockResolvedValue(record());

    const { course } = await getPublicSiteCourseService({ organizationId: ORG_ID, slug: 'intro' });

    expect(course?.sections.map((section) => section.title)).toEqual(['Basics', 'Wrap up']);
    expect(course?.sections[0]?.items).toEqual([
      { id: 'l1', title: 'Welcome', kind: 'lesson' },
      { id: 'e1', title: 'Quiz', kind: 'exercise' }
    ]);
    expect(course?.sections[1]).toMatchObject({ standalone: 'lesson', items: [] });
  });

  it('answers null for a course of another org, an unpublished course and a template', async () => {
    for (const overrides of [
      { org: { id: OTHER_ORG_ID, name: 'Other', siteName: 'other' } },
      { isPublished: false },
      { isTemplate: true }
    ]) {
      mocks.getCourse.mockResolvedValue(record(overrides));

      const payload = await getPublicSiteCourseService({ organizationId: ORG_ID, slug: 'intro' });

      expect(payload.course).toBeNull();
    }
  });

  it('answers null when the course does not exist', async () => {
    mocks.getCourse.mockRejectedValue(new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404));

    const payload = await getPublicSiteCourseService({ organizationId: ORG_ID, slug: 'missing' });

    expect(payload.course).toBeNull();
  });

  it('carries the first lesson of a PUBLIC course so the site can redirect to it', async () => {
    mocks.getCourse.mockResolvedValue(record({ type: 'PUBLIC' }));
    mocks.getPublicCourseTreeService.mockResolvedValue({ items: [{ slug: 'welcome' }] });

    const { course } = await getPublicSiteCourseService({ organizationId: ORG_ID, slug: 'intro' });

    expect(course?.publicFirstItemSlug).toBe('welcome');
  });
});

describe('getPublicSiteCourseEnrollmentService', () => {
  const query = { organizationId: ORG_ID, slug: 'intro' };

  it('reports an anonymous viewer without touching the database', async () => {
    expect(await getPublicSiteCourseEnrollmentService(query, null)).toEqual({ isSignedIn: false, isEnrolled: false });
    expect(mocks.getCourse).not.toHaveBeenCalled();
  });

  it('reports membership of the course for a signed-in viewer', async () => {
    mocks.getCourse.mockResolvedValue(record());
    mocks.isUserCourseMemberOrOrgAdmin.mockResolvedValue(true);

    expect(await getPublicSiteCourseEnrollmentService(query, 'user-1')).toEqual({ isSignedIn: true, isEnrolled: true });
    expect(mocks.isUserCourseMemberOrOrgAdmin).toHaveBeenCalledWith('course-1', 'user-1');
  });

  it('refuses a course of another org instead of leaking its membership', async () => {
    mocks.getCourse.mockResolvedValue(record({ org: { id: OTHER_ORG_ID, name: 'Other', siteName: 'other' } }));

    await expect(getPublicSiteCourseEnrollmentService(query, 'user-1')).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.isUserCourseMemberOrOrgAdmin).not.toHaveBeenCalled();
  });
});

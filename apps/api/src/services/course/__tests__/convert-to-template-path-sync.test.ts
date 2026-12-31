import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  lockOrganizationForUpdate: vi.fn(),
  getCourseById: vi.fn(),
  getCourseOrganizationId: vi.fn(),
  countCourseStudents: vi.fn(),
  countOrgTemplates: vi.fn(),
  updateCourse: vi.fn(),
  getActiveOrganizationPlan: vi.fn(),
  invalidateOrgStats: vi.fn(),
  scheduleCoursePathsProgressSync: vi.fn()
}));

const tx = { id: 'convert-tx' };

vi.mock('@db/drizzle', () => ({ db: { transaction: mocks.transaction } }));

vi.mock('@db/queries', () => ({
  lockOrganizationForUpdate: mocks.lockOrganizationForUpdate,
  getCourseById: mocks.getCourseById,
  getCourseOrganizationId: mocks.getCourseOrganizationId,
  countCourseStudents: mocks.countCourseStudents,
  countOrgTemplates: mocks.countOrgTemplates,
  updateCourse: mocks.updateCourse
}));

vi.mock('@cio/core/services/organization/effective-limits', () => ({
  getEffectiveOrgLimits: async () => ({ planName: 'ENTERPRISE', limits: { templates: { limit: Infinity } } })
}));
vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: mocks.getActiveOrganizationPlan
}));

vi.mock('@cio/core/utils/redis/org-stats-cache', () => ({
  invalidateOrgStats: mocks.invalidateOrgStats
}));

vi.mock('@cio/core/services/learning-path/progress-sync-jobs', () => ({
  scheduleCoursePathsProgressSync: mocks.scheduleCoursePathsProgressSync
}));

vi.mock('@cio/core/services/course/landing-page', () => ({ generateUniqueCourseSlug: vi.fn() }));
vi.mock('@cio/core/services/posthog', () => ({ capturePlanLimitReached: vi.fn() }));
vi.mock('@api/services/course/clone', () => ({ cloneCourse: vi.fn() }));

import { convertCourseToTemplate } from '../course-template';

const COURSE_ID = 'course-1';
const ORG_ID = 'org-1';

describe('convertCourseToTemplate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) => callback(tx));
    mocks.getCourseOrganizationId.mockResolvedValue(ORG_ID);
    mocks.countCourseStudents.mockResolvedValue(0);
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'ENTERPRISE' });
    mocks.countOrgTemplates.mockResolvedValue(0);
    mocks.updateCourse.mockResolvedValue({ id: COURSE_ID, isTemplate: true, isPublished: false });
  });

  it('schedules the learning-path sync after commit when it unpublishes a published course', async () => {
    const order: string[] = [];
    mocks.getCourseById.mockResolvedValue([{ id: COURSE_ID, isTemplate: false, isPublished: true, status: 'ACTIVE' }]);
    mocks.transaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) => {
      const result = await callback(tx);
      order.push('commit');

      return result;
    });
    mocks.scheduleCoursePathsProgressSync.mockImplementation(() => order.push('sync'));

    const updated = await convertCourseToTemplate(COURSE_ID, ORG_ID);

    expect(updated).toMatchObject({ id: COURSE_ID, isTemplate: true });
    expect(mocks.updateCourse).toHaveBeenCalledWith(
      COURSE_ID,
      { isTemplate: true, isPublished: false, templateId: null },
      tx
    );
    expect(mocks.scheduleCoursePathsProgressSync).toHaveBeenCalledWith(COURSE_ID);
    expect(order).toEqual(['commit', 'sync']);
  });

  it('schedules no sync when the course was not published', async () => {
    mocks.getCourseById.mockResolvedValue([{ id: COURSE_ID, isTemplate: false, isPublished: false, status: 'ACTIVE' }]);

    await convertCourseToTemplate(COURSE_ID, ORG_ID);

    expect(mocks.scheduleCoursePathsProgressSync).not.toHaveBeenCalled();
  });

  it('schedules no sync when the conversion is refused', async () => {
    mocks.getCourseById.mockResolvedValue([{ id: COURSE_ID, isTemplate: false, isPublished: true, status: 'ACTIVE' }]);
    mocks.countCourseStudents.mockResolvedValue(2);

    await expect(convertCourseToTemplate(COURSE_ID, ORG_ID)).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.scheduleCoursePathsProgressSync).not.toHaveBeenCalled();
  });
});

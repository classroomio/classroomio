import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/services/organization/student-limit', () => ({ getStudentCapacity: vi.fn() }));
vi.mock('@cio/db/queries/organization/insights', () => ({
  countCertificatesEarned: vi.fn(),
  countOrganizationPeopleByRole: vi.fn(),
  getLearnerGrowth: vi.fn(),
  listOrganizationPeople: vi.fn()
}));
vi.mock('@cio/db/queries/submission/grading-queue', () => ({ getGradableCoursesInOrg: vi.fn() }));
vi.mock('@cio/db/queries/teaching/activity', () => ({ countLearnerActivitySince: vi.fn() }));
vi.mock('@cio/db/queries/teaching/learner-progress', () => ({ getLearnerProgressSummary: vi.fn() }));

import { getOrganizationHealth, listOrganizationPeopleService } from '@api/services/organization/insights';
import {
  countCertificatesEarned,
  countOrganizationPeopleByRole,
  getLearnerGrowth,
  listOrganizationPeople
} from '@cio/db/queries/organization/insights';
import { getGradableCoursesInOrg } from '@cio/db/queries/submission/grading-queue';
import { countLearnerActivitySince } from '@cio/db/queries/teaching/activity';
import { getLearnerProgressSummary } from '@cio/db/queries/teaching/learner-progress';
import { ROLE } from '@cio/utils/constants/roles';

const ORG_ID = 'org-1';

describe('getOrganizationHealth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T10:00:00.000Z'));
    vi.mocked(getGradableCoursesInOrg).mockResolvedValue([
      { id: 'course-1', isPublished: true },
      { id: 'course-2', isPublished: false, title: 'Draft', updatedAt: '2026-12-01T00:00:00.000Z' }
    ] as never);
    vi.mocked(getLearnerProgressSummary).mockResolvedValue({
      enrollments: 10,
      learners: 8,
      activeLearners: 6,
      recentlyActiveLearners: 4,
      averageProgress: 55,
      completedEnrollments: 5
    });
    vi.mocked(countLearnerActivitySince).mockResolvedValue(12);
    vi.mocked(getLearnerGrowth).mockResolvedValue({
      newLearners: 3,
      dailyLearners: [
        { day: '2026-12-11', learners: 7 },
        { day: '2026-12-12', learners: 8 }
      ]
    });
    vi.mocked(countCertificatesEarned).mockResolvedValue(2);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns weekly activity, certificates and learner growth for every course the admin manages', async () => {
    const health = await getOrganizationHealth(ORG_ID, 'admin-1');

    expect(health).toMatchObject({
      learners: 8,
      activeLearners: 6,
      activeLearnersThisWeek: 4,
      newLearnersThisMonth: 3,
      certificates: 2,
      completionRate: 50,
      recentActivity: 12,
      learnerSeries: [
        { day: '2026-12-11', learners: 7 },
        { day: '2026-12-12', learners: 8 }
      ],
      courses: { total: 2, published: 1, drafts: 1 }
    });
    expect(countCertificatesEarned).toHaveBeenCalledWith(['course-1', 'course-2']);
    expect(getLearnerGrowth).toHaveBeenCalledWith(['course-1', 'course-2'], {
      newSince: new Date('2026-12-01T00:00:00.000Z'),
      seriesStart: new Date('2026-11-13T10:00:00.000Z'),
      now: new Date('2026-12-12T10:00:00.000Z')
    });
    expect(getLearnerProgressSummary).toHaveBeenCalledWith(
      ['course-1', 'course-2'],
      new Date('2026-11-12T10:00:00.000Z'),
      new Date('2026-12-12T10:00:00.000Z'),
      new Date('2026-12-05T10:00:00.000Z')
    );
  });
});

describe('listOrganizationPeopleService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listOrganizationPeople).mockResolvedValue({ rows: [], total: 0 });
    vi.mocked(countOrganizationPeopleByRole).mockResolvedValue(
      new Map([
        [ROLE.ADMIN, 1],
        [ROLE.TUTOR, 2],
        [ROLE.STUDENT, 7]
      ])
    );
  });

  it('counts each role filter with the same search', async () => {
    const result = await listOrganizationPeopleService(ORG_ID, {
      role: 'tutors',
      search: 'ann',
      page: 1,
      limit: 20
    });

    expect(result.counts).toEqual({ all: 10, students: 7, tutors: 2, admins: 1 });
    expect(countOrganizationPeopleByRole).toHaveBeenCalledWith({ organizationId: ORG_ID, search: 'ann' });
    expect(listOrganizationPeople).toHaveBeenCalledWith(
      expect.objectContaining({ roleIds: [ROLE.TUTOR], search: 'ann', offset: 0 })
    );
  });
});

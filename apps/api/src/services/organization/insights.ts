import { AppError, ErrorCodes } from '@api/utils/errors';
import { getStudentCapacity } from '@api/services/organization/student-limit';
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
import type { TOrgPeopleQuery, TOrgPeopleRoleFilter } from '@cio/utils/validation/organization';

const DAY_MS = 24 * 60 * 60 * 1000;

const ACTIVE_LEARNER_WINDOW_DAYS = 30;

const RECENT_ACTIVITY_WINDOW_DAYS = 7;

const LEARNER_SERIES_DAYS = 30;

const DRAFT_COURSES_LIMIT = 10;

const ROLE_IDS_BY_FILTER: Record<TOrgPeopleRoleFilter, number[]> = {
  all: [ROLE.ADMIN, ROLE.TUTOR, ROLE.STUDENT],
  students: [ROLE.STUDENT],
  tutors: [ROLE.TUTOR],
  admins: [ROLE.ADMIN]
};

const ROLE_KEY_BY_ID: Record<number, 'admin' | 'tutor' | 'student'> = {
  [ROLE.ADMIN]: 'admin',
  [ROLE.TUTOR]: 'tutor',
  [ROLE.STUDENT]: 'student'
};

function toAppError(error: unknown, fallback: string): AppError {
  if (error instanceof AppError) return error;

  return new AppError(error instanceof Error ? error.message : fallback, ErrorCodes.INTERNAL_ERROR, 500);
}

/**
 * Organization health for the admin home: learners active in the last 30 and 7 days, the share of enrollments
 * finished, average progress, student events in the last 7 days, certificates earned, learners new this calendar month
 * (UTC), the running learner total for each of the last 30 days, course counts, and the draft courses most recently
 * edited.
 */
export async function getOrganizationHealth(orgId: string, adminProfileId: string) {
  try {
    const courses = await getGradableCoursesInOrg(orgId, adminProfileId, true);
    const courseIds = courses.map((course) => course.id);
    const now = new Date();
    const activeSince = new Date(now.getTime() - ACTIVE_LEARNER_WINDOW_DAYS * DAY_MS);
    const recentSince = new Date(now.getTime() - RECENT_ACTIVITY_WINDOW_DAYS * DAY_MS);
    const seriesStart = new Date(now.getTime() - (LEARNER_SERIES_DAYS - 1) * DAY_MS);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [summary, recentActivity, growth, certificates] = await Promise.all([
      getLearnerProgressSummary(courseIds, activeSince, now, recentSince),
      countLearnerActivitySince(courseIds, recentSince),
      getLearnerGrowth(courseIds, { newSince: monthStart, seriesStart, now }),
      countCertificatesEarned(courseIds)
    ]);
    const drafts = courses
      .filter((course) => !course.isPublished)
      .sort((left, right) => (right.updatedAt ?? '').localeCompare(left.updatedAt ?? ''));

    return {
      learners: summary.learners,
      activeLearners: summary.activeLearners,
      activeLearnersThisWeek: summary.recentlyActiveLearners,
      newLearnersThisMonth: growth.newLearners,
      learnerSeries: growth.dailyLearners,
      certificates,
      completionRate:
        summary.enrollments > 0 ? Math.round((summary.completedEnrollments / summary.enrollments) * 100) : 0,
      averageProgress: summary.averageProgress,
      recentActivity,
      courses: { total: courses.length, published: courses.length - drafts.length, drafts: drafts.length },
      draftCourses: drafts.slice(0, DRAFT_COURSES_LIMIT).map((course) => ({
        id: course.id,
        title: course.title,
        type: course.type,
        bannerImage: course.bannerImage,
        logo: course.logo,
        updatedAt: course.updatedAt
      }))
    };
  } catch (error) {
    throw toAppError(error, 'Failed to load organization health');
  }
}

/**
 * Organization members filtered by role and search, newest first, with each one's course count, and how many members
 * match the search in each role filter.
 */
export async function listOrganizationPeopleService(orgId: string, query: TOrgPeopleQuery) {
  try {
    const search = query.search || undefined;
    const [{ rows, total }, countsByRoleId] = await Promise.all([
      listOrganizationPeople({
        organizationId: orgId,
        roleIds: ROLE_IDS_BY_FILTER[query.role],
        search,
        limit: query.limit,
        offset: (query.page - 1) * query.limit
      }),
      countOrganizationPeopleByRole({ organizationId: orgId, search })
    ]);
    const countFor = (filter: TOrgPeopleRoleFilter) =>
      ROLE_IDS_BY_FILTER[filter].reduce((sum, roleId) => sum + (countsByRoleId.get(roleId) ?? 0), 0);
    const students = countFor('students');
    const tutors = countFor('tutors');
    const admins = countFor('admins');
    const all = countFor('all');

    return {
      items: rows.map((row) => ({
        memberId: row.memberId,
        profileId: row.profileId,
        fullname: row.fullname || row.username || row.email || '',
        email: row.email,
        avatarUrl: row.avatarUrl,
        role: ROLE_KEY_BY_ID[row.roleId] ?? 'student',
        status: row.status,
        invited: !row.profileId,
        joinedAt: row.joinedAt,
        lastActiveAt: row.lastActiveAt,
        courseCount: row.courseCount
      })),
      counts: { all, students, tutors, admins },
      pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) }
    };
  } catch (error) {
    throw toAppError(error, 'Failed to load organization people');
  }
}

/** Active students against the plan's limit, so invite actions can be turned off before they fail. */
export async function getOrganizationStudentCapacity(orgId: string) {
  try {
    return await getStudentCapacity(orgId);
  } catch (error) {
    throw toAppError(error, 'Failed to load student capacity');
  }
}

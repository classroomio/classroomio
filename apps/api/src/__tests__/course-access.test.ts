import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/group', () => ({
  getCourseProgramAccess: vi.fn(),
  getCourseMemberAccess: vi.fn()
}));

vi.mock('@api/utils/redis/course-content-cache', () => ({
  getCachedCourseContentItemsForStudentAccessCheck: vi.fn()
}));

vi.mock('@api/services/learning-path', () => ({
  assertCourseNotLockedForStudent: vi.fn()
}));

vi.mock('@cio/core/services/course/course', () => ({
  ensureProgramCourseAccess: vi.fn(),
  isCourseClosedByUnpublishedPaths: vi.fn()
}));

vi.mock('@cio/core/services/course/progression', () => ({
  assertStudentCanAccessContent: vi.fn()
}));

vi.mock('@cio/db/queries/course/course', () => ({
  getCourseById: vi.fn(),
  getCourseProgress: vi.fn()
}));

vi.mock('@cio/db/queries/course/content', () => ({
  getCourseContentItems: vi.fn()
}));

import {
  assertEnrolledStudentContentAccess,
  assertEnrolledStudentCourseAccess,
  canProfileReachCourse,
  canProfileReachPublishedCourse
} from '@api/services/course/access';
import { ensureProgramCourseAccess, isCourseClosedByUnpublishedPaths } from '@cio/core/services/course/course';
import { assertStudentCanAccessContent } from '@cio/core/services/course/progression';
import { getCourseById, getCourseProgress } from '@cio/db/queries/course/course';
import { getCourseMemberAccess, getCourseProgramAccess } from '@cio/db/queries/group';
import { getCachedCourseContentItemsForStudentAccessCheck } from '@api/utils/redis/course-content-cache';
import { ContentType, ROLE } from '@cio/utils/constants';

const COURSE_ID = 'course-1';
const PROFILE_ID = 'profile-1';

function programAccess(organizationId: string | null, roleId = 3) {
  return {
    courseId: COURSE_ID,
    courseGroupId: 'group-1',
    organizationId,
    profileEmail: 'student@example.com',
    roleId
  };
}

function memberAccess(hasAccess: boolean) {
  return { isMember: hasAccess, isTeamMemberOrAdmin: hasAccess, hasLiveGrant: hasAccess };
}

function courseRow(isPublished: boolean) {
  return [{ id: COURSE_ID, isPublished }] as Awaited<ReturnType<typeof getCourseById>>;
}

describe('canProfileReachCourse', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('accepts course members and org admins without checking programs', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(true));

    await expect(canProfileReachCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
    expect(getCourseProgramAccess).not.toHaveBeenCalled();
  });

  it('accepts members of a program that includes the course', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));
    vi.mocked(getCourseProgramAccess).mockResolvedValue(programAccess('org-1'));

    await expect(canProfileReachCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
  });

  it('rejects profiles with no course or program access', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));
    vi.mocked(getCourseProgramAccess).mockResolvedValue(null);

    await expect(canProfileReachCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
  });

  it('rejects program access whose course group has no organization', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));
    vi.mocked(getCourseProgramAccess).mockResolvedValue(programAccess(null));

    await expect(canProfileReachCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
  });

  it('never backfills program members into the course', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));
    vi.mocked(getCourseProgramAccess).mockResolvedValue(programAccess('org-1'));

    await canProfileReachCourse(COURSE_ID, PROFILE_ID);

    expect(ensureProgramCourseAccess).not.toHaveBeenCalled();
  });
});

describe('canProfileReachPublishedCourse', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(false);
  });

  it('accepts course team members and org admins in an unpublished course', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(true));

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
    expect(getCourseById).not.toHaveBeenCalled();
  });

  it('accepts program tutors in an unpublished course', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));
    vi.mocked(getCourseProgramAccess).mockResolvedValue(programAccess('org-1', 2));

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
    expect(getCourseById).not.toHaveBeenCalled();
  });

  it('rejects a program tutor who is a student of the unpublished course', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue({
      isMember: true,
      isTeamMemberOrAdmin: false,
      hasLiveGrant: true
    });
    vi.mocked(getCourseProgramAccess).mockResolvedValue(programAccess('org-1', 2));
    vi.mocked(getCourseById).mockResolvedValue(courseRow(false));

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
  });

  it('accepts an enrolled learner once the course is published', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue({
      isMember: true,
      isTeamMemberOrAdmin: false,
      hasLiveGrant: true
    });
    vi.mocked(getCourseProgramAccess).mockResolvedValue(null);
    vi.mocked(getCourseById).mockResolvedValue(courseRow(true));

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
  });

  it('rejects an enrolled learner while the course is unpublished', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue({
      isMember: true,
      isTeamMemberOrAdmin: false,
      hasLiveGrant: true
    });
    vi.mocked(getCourseProgramAccess).mockResolvedValue(null);
    vi.mocked(getCourseById).mockResolvedValue(courseRow(false));

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
  });

  it('rejects a program student while the course is unpublished', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));
    vi.mocked(getCourseProgramAccess).mockResolvedValue(programAccess('org-1'));
    vi.mocked(getCourseById).mockResolvedValue(courseRow(false));

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
  });

  it('rejects profiles with no course or program access without reading the course', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));
    vi.mocked(getCourseProgramAccess).mockResolvedValue(null);

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
    expect(getCourseById).not.toHaveBeenCalled();
  });

  it('rejects a learner who reaches the published course only through unpublished learning paths', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue({
      isMember: true,
      isTeamMemberOrAdmin: false,
      hasLiveGrant: true
    });
    vi.mocked(getCourseProgramAccess).mockResolvedValue(null);
    vi.mocked(getCourseById).mockResolvedValue(courseRow(true));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(true);

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
    expect(isCourseClosedByUnpublishedPaths).toHaveBeenCalledWith(COURSE_ID, PROFILE_ID);
  });

  it('accepts a learner whose unpublished-path course still opens through a program or org admin role', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue({
      isMember: true,
      isTeamMemberOrAdmin: false,
      hasLiveGrant: true
    });
    vi.mocked(getCourseProgramAccess).mockResolvedValue(programAccess('org-1'));
    vi.mocked(getCourseById).mockResolvedValue(courseRow(true));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(false);

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
    expect(isCourseClosedByUnpublishedPaths).toHaveBeenCalledWith(COURSE_ID, PROFILE_ID);
  });

  it('accepts course team members without checking learning paths', async () => {
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(true));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(true);

    await expect(canProfileReachPublishedCourse(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
    expect(isCourseClosedByUnpublishedPaths).not.toHaveBeenCalled();
  });
});

function progressRow(roleId: number) {
  return { roleId } as Awaited<ReturnType<typeof getCourseProgress>>;
}

describe('assertEnrolledStudentCourseAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCourseById).mockResolvedValue(courseRow(true));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(false);
  });

  it('returns 404 to a student who reaches the course only through unpublished learning paths', async () => {
    vi.mocked(getCourseProgress).mockResolvedValue(progressRow(ROLE.STUDENT));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(true);
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));

    await expect(
      assertEnrolledStudentCourseAccess({ courseId: COURSE_ID, profileId: PROFILE_ID })
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('lets an org admin holding a student row through a course hidden from students', async () => {
    vi.mocked(getCourseProgress).mockResolvedValue(progressRow(ROLE.STUDENT));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(true);
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(true));

    await expect(
      assertEnrolledStudentCourseAccess({ courseId: COURSE_ID, profileId: PROFILE_ID })
    ).resolves.toBeUndefined();
  });

  it('lets a student through once a published path or a direct grant opens the course', async () => {
    vi.mocked(getCourseProgress).mockResolvedValue(progressRow(ROLE.STUDENT));

    await expect(
      assertEnrolledStudentCourseAccess({ courseId: COURSE_ID, profileId: PROFILE_ID })
    ).resolves.toBeUndefined();
    expect(isCourseClosedByUnpublishedPaths).toHaveBeenCalledWith(COURSE_ID, PROFILE_ID);
  });

  it('lets the course team through without checking learning paths', async () => {
    vi.mocked(getCourseProgress).mockResolvedValue(progressRow(ROLE.TUTOR));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(true);

    await expect(
      assertEnrolledStudentCourseAccess({ courseId: COURSE_ID, profileId: PROFILE_ID })
    ).resolves.toBeUndefined();
    expect(isCourseClosedByUnpublishedPaths).not.toHaveBeenCalled();
  });
});

describe('assertEnrolledStudentContentAccess', () => {
  const contentParams = {
    courseId: COURSE_ID,
    profileId: PROFILE_ID,
    contentId: 'lesson-1',
    type: ContentType.Lesson as const
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCourseById).mockResolvedValue(courseRow(true));
    vi.mocked(getCachedCourseContentItemsForStudentAccessCheck).mockResolvedValue([]);
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(false);
  });

  it('returns 404 to a student who reaches the course only through unpublished learning paths', async () => {
    vi.mocked(getCourseProgress).mockResolvedValue(progressRow(ROLE.STUDENT));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(true);
    vi.mocked(getCourseMemberAccess).mockResolvedValue(memberAccess(false));

    await expect(assertEnrolledStudentContentAccess(contentParams)).rejects.toMatchObject({ statusCode: 404 });
    expect(assertStudentCanAccessContent).not.toHaveBeenCalled();
  });

  it('goes on to the content checks for a student the course opens to', async () => {
    vi.mocked(getCourseProgress).mockResolvedValue(progressRow(ROLE.STUDENT));

    await assertEnrolledStudentContentAccess(contentParams);

    expect(assertStudentCanAccessContent).toHaveBeenCalled();
  });

  it('lets a tutor read content of a course students reach only through unpublished paths', async () => {
    vi.mocked(getCourseProgress).mockResolvedValue(progressRow(ROLE.TUTOR));
    vi.mocked(isCourseClosedByUnpublishedPaths).mockResolvedValue(true);

    await expect(assertEnrolledStudentContentAccess(contentParams)).resolves.toBeUndefined();
    expect(isCourseClosedByUnpublishedPaths).not.toHaveBeenCalled();
  });
});

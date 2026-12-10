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
  ensureProgramCourseAccess: vi.fn()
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

import { canProfileReachCourse, canProfileReachPublishedCourse } from '@api/services/course/access';
import { ensureProgramCourseAccess } from '@cio/core/services/course/course';
import { getCourseById } from '@cio/db/queries/course/course';
import { getCourseMemberAccess, getCourseProgramAccess } from '@cio/db/queries/group';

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
});

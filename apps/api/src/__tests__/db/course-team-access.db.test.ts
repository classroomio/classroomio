import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  canAccessCourseSubmissions,
  getCourseMemberAccess,
  isActiveOrgTutorOfCourseCohort,
  isCourseTeamMemberOrOrgAdmin
} from '@cio/db/queries/group';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

import { insertStandardSeedRows } from './seed-rows';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type OrgStatus = 'ACTIVE' | 'DEACTIVATED' | 'ARCHIVED';
type OrgMembership = { org: 'A' | 'B'; role: number; status?: OrgStatus };
type CohortMembership = { cohort: 'withCourse' | 'withoutCourse' | 'foreign'; role: number };
type Expected = { team: boolean; cohortTutor: boolean };

type AccessCase = {
  label: string;
  course?: 'courseA' | 'orphanCourse';
  orgMemberships?: OrgMembership[];
  courseRole?: number;
  cohortMemberships?: CohortMembership[];
  expected: Expected;
};

const CASES: AccessCase[] = [
  {
    label: 'active org admin',
    orgMemberships: [{ org: 'A', role: ROLE.ADMIN }],
    expected: { team: true, cohortTutor: false }
  },
  {
    label: 'deactivated org admin',
    orgMemberships: [{ org: 'A', role: ROLE.ADMIN, status: 'DEACTIVATED' }],
    expected: { team: false, cohortTutor: false }
  },
  {
    label: 'course tutor with active org membership',
    orgMemberships: [{ org: 'A', role: ROLE.TUTOR }],
    courseRole: ROLE.TUTOR,
    expected: { team: true, cohortTutor: false }
  },
  {
    label: 'course admin who is an org student',
    orgMemberships: [{ org: 'A', role: ROLE.STUDENT }],
    courseRole: ROLE.ADMIN,
    expected: { team: true, cohortTutor: false }
  },
  {
    label: 'course tutor whose org membership is archived',
    orgMemberships: [{ org: 'A', role: ROLE.TUTOR, status: 'ARCHIVED' }],
    courseRole: ROLE.TUTOR,
    expected: { team: false, cohortTutor: false }
  },
  {
    label: 'course tutor with no org membership',
    courseRole: ROLE.TUTOR,
    expected: { team: false, cohortTutor: false }
  },
  {
    label: 'course student',
    orgMemberships: [{ org: 'A', role: ROLE.STUDENT }],
    courseRole: ROLE.STUDENT,
    expected: { team: false, cohortTutor: false }
  },
  {
    label: 'org tutor who tutors a cohort with the course',
    orgMemberships: [{ org: 'A', role: ROLE.TUTOR }],
    cohortMemberships: [{ cohort: 'withCourse', role: ROLE.TUTOR }],
    expected: { team: false, cohortTutor: true }
  },
  {
    label: 'org tutor who is a cohort admin of a cohort with the course',
    orgMemberships: [{ org: 'A', role: ROLE.TUTOR }],
    cohortMemberships: [{ cohort: 'withCourse', role: ROLE.ADMIN }],
    expected: { team: false, cohortTutor: true }
  },
  {
    label: 'deactivated org tutor who tutors a cohort with the course',
    orgMemberships: [{ org: 'A', role: ROLE.TUTOR, status: 'DEACTIVATED' }],
    cohortMemberships: [{ cohort: 'withCourse', role: ROLE.TUTOR }],
    expected: { team: false, cohortTutor: false }
  },
  {
    label: 'org admin who tutors a cohort with the course',
    orgMemberships: [{ org: 'A', role: ROLE.ADMIN }],
    cohortMemberships: [{ cohort: 'withCourse', role: ROLE.TUTOR }],
    expected: { team: true, cohortTutor: false }
  },
  {
    label: 'org tutor who is a student of a cohort with the course',
    orgMemberships: [{ org: 'A', role: ROLE.TUTOR }],
    cohortMemberships: [{ cohort: 'withCourse', role: ROLE.STUDENT }],
    expected: { team: false, cohortTutor: false }
  },
  {
    label: 'org tutor who tutors a cohort without the course',
    orgMemberships: [{ org: 'A', role: ROLE.TUTOR }],
    cohortMemberships: [{ cohort: 'withoutCourse', role: ROLE.TUTOR }],
    expected: { team: false, cohortTutor: false }
  },
  {
    label: "org tutor who tutors another org's cohort that lists the course",
    orgMemberships: [
      { org: 'A', role: ROLE.TUTOR },
      { org: 'B', role: ROLE.TUTOR }
    ],
    cohortMemberships: [{ cohort: 'foreign', role: ROLE.TUTOR }],
    expected: { team: false, cohortTutor: false }
  },
  {
    label: 'admin of another org',
    orgMemberships: [{ org: 'B', role: ROLE.ADMIN }],
    expected: { team: false, cohortTutor: false }
  },
  {
    label: 'course tutor of a course whose group has no org',
    course: 'orphanCourse',
    courseRole: ROLE.TUTOR,
    expected: { team: true, cohortTutor: false }
  },
  {
    label: 'org admin, for a course whose group has no org',
    course: 'orphanCourse',
    orgMemberships: [{ org: 'A', role: ROLE.ADMIN }],
    expected: { team: false, cohortTutor: false }
  }
];

describe.skipIf(!shouldRun)('course-team access rule (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgIds = { A: randomUUID(), B: randomUUID() };
  const profileIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds = { courseA: '', orphanCourse: '', otherCourse: '' };
  const cohortIds = { withCourse: '', withoutCourse: '', foreign: '' };
  const profileByLabel = new Map<string, string>();

  async function createGroupWithCourse(organizationId: string | null, title: string) {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId }).returning();
    groupIds.push(group.id);
    const [course] = await db
      .insert(schema.course)
      .values({ title, description: '', groupId: group.id, slug: `${title}-${suffix}`, status: 'ACTIVE' })
      .returning();

    return { groupId: group.id, courseId: course.id };
  }

  async function createCohort(organizationId: string, name: string, courseId: string | null) {
    const [cohort] = await db.insert(schema.cohort).values({ organizationId, name }).returning();
    if (courseId) await db.insert(schema.cohortCourse).values({ cohortId: cohort.id, courseId });

    return cohort.id;
  }

  async function createProfile(index: number) {
    const label = `team-access-${index}-${suffix}`;
    const email = `${label}@team-access.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: label, email });
    profileIds.push(userRow.id);

    return userRow.id;
  }

  const groupIdByCourse = new Map<string, string>();

  beforeAll(async () => {
    await insertStandardSeedRows();
    await db.insert(schema.organization).values([
      { id: orgIds.A, name: `Team access A ${suffix}`, siteName: `team-access-a-${suffix}` },
      { id: orgIds.B, name: `Team access B ${suffix}`, siteName: `team-access-b-${suffix}` }
    ]);

    const courseA = await createGroupWithCourse(orgIds.A, 'team-access-course-a');
    const orphanCourse = await createGroupWithCourse(null, 'team-access-orphan');
    const otherCourse = await createGroupWithCourse(orgIds.A, 'team-access-other');
    courseIds.courseA = courseA.courseId;
    courseIds.orphanCourse = orphanCourse.courseId;
    courseIds.otherCourse = otherCourse.courseId;
    groupIdByCourse.set('courseA', courseA.groupId);
    groupIdByCourse.set('orphanCourse', orphanCourse.groupId);

    cohortIds.withCourse = await createCohort(orgIds.A, `with-course-${suffix}`, courseIds.courseA);
    cohortIds.withoutCourse = await createCohort(orgIds.A, `without-course-${suffix}`, courseIds.otherCourse);
    cohortIds.foreign = await createCohort(orgIds.B, `foreign-${suffix}`, courseIds.courseA);

    for (const [index, accessCase] of CASES.entries()) {
      const profileId = await createProfile(index);
      profileByLabel.set(accessCase.label, profileId);

      for (const membership of accessCase.orgMemberships ?? []) {
        await db.insert(schema.organizationmember).values({
          organizationId: orgIds[membership.org],
          profileId,
          roleId: membership.role,
          verified: true,
          status: membership.status ?? 'ACTIVE'
        });
      }

      if (accessCase.courseRole) {
        const groupId = groupIdByCourse.get(accessCase.course ?? 'courseA')!;
        await db.insert(schema.groupmember).values({ groupId, profileId, roleId: accessCase.courseRole });
      }

      for (const membership of accessCase.cohortMemberships ?? []) {
        await db
          .insert(schema.cohortMember)
          .values({ cohortId: cohortIds[membership.cohort], profileId, roleId: membership.role });
      }
    }
  });

  afterAll(async () => {
    const allCohortIds = Object.values(cohortIds).filter(Boolean);
    const allCourseIds = Object.values(courseIds).filter(Boolean);

    await db.delete(schema.cohortMember).where(inArray(schema.cohortMember.cohortId, allCohortIds));
    await db.delete(schema.cohortCourse).where(inArray(schema.cohortCourse.cohortId, allCohortIds));
    await db.delete(schema.cohort).where(inArray(schema.cohort.id, allCohortIds));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
    await db.delete(schema.course).where(inArray(schema.course.id, allCourseIds));
    await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.profileId, profileIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, Object.values(orgIds)));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  for (const accessCase of CASES) {
    it(`${accessCase.label}: team ${accessCase.expected.team}, cohort tutor ${accessCase.expected.cohortTutor}`, async () => {
      const profileId = profileByLabel.get(accessCase.label)!;
      const courseId = courseIds[accessCase.course ?? 'courseA'];
      const { team, cohortTutor } = accessCase.expected;

      const memberAccess = await getCourseMemberAccess(courseId, profileId);

      expect(await isCourseTeamMemberOrOrgAdmin(courseId, profileId)).toBe(team);
      expect(memberAccess.isTeamMemberOrAdmin).toBe(team);
      expect(await isActiveOrgTutorOfCourseCohort(courseId, profileId)).toBe(cohortTutor);
      expect(await canAccessCourseSubmissions(courseId, profileId)).toBe(team || cohortTutor);
    });
  }

  it('denies every check for a course that does not exist', async () => {
    const profileId = profileByLabel.get('active org admin')!;
    const missingCourseId = randomUUID();

    expect(await isCourseTeamMemberOrOrgAdmin(missingCourseId, profileId)).toBe(false);
    expect(await isActiveOrgTutorOfCourseCohort(missingCourseId, profileId)).toBe(false);
    expect(await canAccessCourseSubmissions(missingCourseId, profileId)).toBe(false);
  });
});

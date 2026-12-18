import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import {
  parseCourseIdsFromInviteMetadata,
  parseMigrationCourseIdsFromInviteMetadata
} from '@cio/utils/functions/invite-metadata';

vi.mock('@cio/core/utils/redis/org-stats-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateOrgStats: async () => undefined
}));

const { supersedeStudentOrgInvites } = await import('@cio/core/services/organization/supersede-invites');
const { acceptOrganizationInvite } = await import('@api/services/organization/invite');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

describe('migrated courses on organization invites (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds: string[] = [];
  let orgId = '';
  let adminId = '';
  const course: Record<'a' | 'b' | 'c', string> = { a: '', b: '', c: '' };

  const email = (label: string) => `${label}-${suffix}@invite-source.test`;

  const createProfile = async (label: string) => {
    const id = randomUUID();
    userIds.push(id);
    await db.insert(schema.user).values({ id, name: label, email: email(label), emailVerified: true });
    await db
      .insert(schema.profile)
      .values({ id, fullname: label, username: `${label}-${suffix}`, email: email(label) });

    return id;
  };

  const createCourse = async (label: string) => {
    const [group] = await db.insert(schema.group).values({ name: label, organizationId: orgId }).returning();
    groupIds.push(group!.id);
    const [row] = await db
      .insert(schema.course)
      .values({ title: label, description: '', groupId: group!.id, slug: `${label}-${suffix}`, isPublished: true })
      .returning();
    courseIds.push(row!.id);

    return row!.id;
  };

  const invite = async (
    label: string,
    input: { courseIds?: string[]; removeCourseIds?: string[]; migrated?: boolean }
  ) => {
    const result = await db.transaction((tx) =>
      supersedeStudentOrgInvites(tx, {
        orgId,
        emails: [email(label)],
        courseIds: input.courseIds,
        removeCourseIds: input.removeCourseIds,
        invitedByProfileId: adminId,
        source: input.migrated ? 'MIGRATION' : 'AUDIENCE_IMPORT',
        migrationCourseIds: input.migrated ? input.courseIds : undefined,
        reissue: 'always'
      })
    );

    return result.tokenByEmail.get(email(label))!;
  };

  const liveInvite = async (label: string) => {
    const [row] = await db
      .select()
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, orgId),
          eq(schema.organizationInvite.email, email(label)),
          eq(schema.organizationInvite.isRevoked, false)
        )
      );
    return row!;
  };

  const rows = (expected: Record<string, string>) => Object.entries(expected).sort();

  const accept = async (label: string, token: string) => {
    const profileId = await createProfile(label);
    await acceptOrganizationInvite(token, { id: profileId, email: email(label), emailVerified: true } as never);

    const grants = await db
      .select({ courseId: schema.courseEnrollmentGrant.courseId, source: schema.courseEnrollmentGrant.source })
      .from(schema.courseEnrollmentGrant)
      .where(eq(schema.courseEnrollmentGrant.profileId, profileId));

    return grants.map((grant) => [grant.courseId, grant.source]).sort();
  };

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    orgId = randomUUID();
    await db
      .insert(schema.organization)
      .values({ id: orgId, name: 'invite-source', siteName: `invite-source-${suffix}` });
    adminId = await createProfile('admin');
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true, status: 'ACTIVE' });
    course.a = await createCourse('migrated-a');
    course.b = await createCourse('normal-b');
    course.c = await createCourse('migrated-c');
  });

  afterAll(async () => {
    await db.delete(schema.courseEnrollmentGrant).where(inArray(schema.courseEnrollmentGrant.courseId, courseIds));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
    await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    await db.delete(schema.organizationInvite).where(eq(schema.organizationInvite.organizationId, orgId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('grants a migrated course as MIGRATION and a normal course on the same merged invite as ORG_AUDIENCE', async () => {
    await invite('ada', { courseIds: [course.a], migrated: true });
    const token = await invite('ada', { courseIds: [course.b] });

    const metadata = (await liveInvite('ada')).metadata;
    expect(parseCourseIdsFromInviteMetadata(metadata).sort()).toEqual([course.a, course.b].sort());
    expect(parseMigrationCourseIdsFromInviteMetadata(metadata)).toEqual([course.a]);

    expect(await accept('ada', token)).toEqual(rows({ [course.a]: 'MIGRATION', [course.b]: 'ORG_AUDIENCE' }));
  });

  it('leaves a normal invite unchanged', async () => {
    const token = await invite('bob', { courseIds: [course.b] });

    expect(parseMigrationCourseIdsFromInviteMetadata((await liveInvite('bob')).metadata)).toEqual([]);
    expect(await accept('bob', token)).toEqual(rows({ [course.b]: 'ORG_AUDIENCE' }));
  });

  it('keeps every migrated course through merges and drops the label of one the admin removed', async () => {
    await invite('cy', { courseIds: [course.a], migrated: true });
    await invite('cy', { courseIds: [course.c], migrated: true });
    await invite('cy', { courseIds: [course.b] });
    expect(parseMigrationCourseIdsFromInviteMetadata((await liveInvite('cy')).metadata)).toEqual([course.a, course.c]);

    const token = await invite('cy', { removeCourseIds: [course.a] });
    const metadata = (await liveInvite('cy')).metadata;
    expect(parseCourseIdsFromInviteMetadata(metadata).sort()).toEqual([course.b, course.c].sort());
    expect((metadata as { migrationCourseIds?: string[] }).migrationCourseIds).toEqual([course.c]);

    expect(await accept('cy', token)).toEqual(rows({ [course.c]: 'MIGRATION', [course.b]: 'ORG_AUDIENCE' }));
  });

  it('grants a migrated course the admin removed and then added back normally as ORG_AUDIENCE', async () => {
    await invite('dee', { courseIds: [course.a, course.c], migrated: true });
    await invite('dee', { removeCourseIds: [course.a] });
    const token = await invite('dee', { courseIds: [course.a] });

    expect(await accept('dee', token)).toEqual(rows({ [course.a]: 'ORG_AUDIENCE', [course.c]: 'MIGRATION' }));
  });

  it('reads a migration label only while its course is still on the invite', () => {
    const metadata = { courseIds: [course.b], migrationCourseIds: [course.a, course.b] };

    expect(parseMigrationCourseIdsFromInviteMetadata(metadata)).toEqual([course.b]);
  });
});

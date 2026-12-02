import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { eq, inArray, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const MIGRATION_PATH = path.resolve(__dirname, '../../../../../packages/db/src/migrations/0059_course_cohorts.sql');

class RollbackSignal extends Error {}

/** Returns the backfill statements of the cohorts migration, without the DDL before or the unique keys after. */
function readBackfillStatements(): string[] {
  const migration = readFileSync(MIGRATION_PATH, 'utf8');
  const start = migration.indexOf('--> Backfill 1');
  const end = migration.indexOf('--> Unique keys move to the enrollment');

  return migration
    .slice(start, end)
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

describe.skipIf(!shouldRun)('course cohorts migration backfill (database)', () => {
  it('moves roster students into their earliest link group and keeps progress on the moved student row', async () => {
    const suffix = randomUUID().slice(0, 8);
    const profileIds = {
      direct: randomUUID(),
      bothRosters: randomUUID(),
      tutor: randomUUID(),
      laterRosterOnly: randomUUID(),
      tutorThenStudent: randomUUID()
    };

    const outcome = await db
      .transaction(async (tx) => {
        for (const [label, profileId] of Object.entries(profileIds)) {
          const email = `${label}-${profileId}@example.com`;
          await tx.insert(schema.user).values({ id: profileId, name: label, email });
          await tx
            .insert(schema.profile)
            .values({ id: profileId, fullname: label, username: `${label}-${suffix}`, email });
        }

        const [organization] = await tx
          .insert(schema.organization)
          .values({ name: `Backfill ${suffix}`, siteName: `backfill-${suffix}` })
          .returning();
        const organizationId = organization!.id;
        const [directGroup] = await tx
          .insert(schema.group)
          .values({ name: `Direct ${suffix}`, organizationId })
          .returning();
        const directGroupId = directGroup!.id;
        const [course] = await tx
          .insert(schema.course)
          .values({ title: 'Backfill course', description: 'Fixture', groupId: directGroupId })
          .returning();
        const courseId = course!.id;
        const [lesson] = await tx
          .insert(schema.lesson)
          .values({ courseId, title: 'Lesson 1', order: 1, slug: `lesson-${suffix}` })
          .returning();
        const lessonId = lesson!.id;

        const originalMembers = await tx
          .insert(schema.groupmember)
          .values([
            { groupId: directGroupId, roleId: ROLE.STUDENT, profileId: profileIds.direct },
            { groupId: directGroupId, roleId: ROLE.STUDENT, profileId: profileIds.bothRosters, createdAt: null },
            { groupId: directGroupId, roleId: ROLE.TUTOR, profileId: profileIds.tutor },
            { groupId: directGroupId, roleId: ROLE.STUDENT, profileId: profileIds.laterRosterOnly },
            { groupId: directGroupId, roleId: ROLE.STUDENT, profileId: profileIds.tutorThenStudent }
          ])
          .returning();
        const originalMemberIds = new Set(originalMembers.map((member) => member.id));

        const [spring, autumn] = await tx
          .insert(schema.cohort)
          .values([
            { organizationId, name: `Spring ${suffix}` },
            { organizationId, name: `Autumn ${suffix}` }
          ])
          .returning();
        await tx.insert(schema.cohortMember).values([
          { cohortId: spring!.id, roleId: ROLE.STUDENT, profileId: profileIds.bothRosters },
          { cohortId: autumn!.id, roleId: ROLE.STUDENT, profileId: profileIds.bothRosters },
          { cohortId: autumn!.id, roleId: ROLE.STUDENT, profileId: profileIds.laterRosterOnly },
          { cohortId: spring!.id, roleId: ROLE.TUTOR, profileId: profileIds.tutor },
          { cohortId: spring!.id, roleId: ROLE.TUTOR, profileId: profileIds.tutorThenStudent },
          { cohortId: autumn!.id, roleId: ROLE.STUDENT, profileId: profileIds.tutorThenStudent }
        ]);
        const springAddedAt = new Date('2026-01-01T00:00:00Z').toISOString();
        const autumnAddedAt = new Date('2026-06-01T00:00:00Z').toISOString();
        await tx.insert(schema.cohortCourse).values([
          { cohortId: autumn!.id, courseId, addedAt: autumnAddedAt },
          { cohortId: spring!.id, courseId, addedAt: springAddedAt }
        ]);
        await tx
          .insert(schema.lessonCompletion)
          .values(Object.values(profileIds).map((profileId) => ({ lessonId, profileId, isComplete: true })));

        await tx.execute(sql`UPDATE "cohort_course" SET "group_id" = NULL WHERE "course_id" = ${courseId}`);
        for (const statement of readBackfillStatements()) {
          await tx.execute(sql.raw(statement));
        }

        const links = await tx.select().from(schema.cohortCourse).where(eq(schema.cohortCourse.courseId, courseId));
        const groupLabel = new Map<string, string>([[directGroupId, 'Direct']]);
        for (const link of links) {
          groupLabel.set(link.groupId!, link.cohortId === spring!.id ? 'Spring' : 'Autumn');
        }

        const members = await tx
          .select()
          .from(schema.groupmember)
          .where(inArray(schema.groupmember.groupId, [...groupLabel.keys()]));
        const completions = await tx
          .select()
          .from(schema.lessonCompletion)
          .where(eq(schema.lessonCompletion.lessonId, lessonId));

        const enrollments = members
          .map((member) => {
            const label = Object.entries(profileIds).find(([, profileId]) => profileId === member.profileId)![0];
            const completionCount = completions.filter((row) => row.groupMemberId === member.id).length;

            return {
              person: label,
              group: groupLabel.get(member.groupId)!,
              originalRow: originalMemberIds.has(member.id),
              completions: completionCount
            };
          })
          .sort((left, right) => `${left.person}${left.group}`.localeCompare(`${right.person}${right.group}`));
        const unassignedCompletions = completions.filter((row) => row.groupMemberId === null).length;

        throw new RollbackSignal(JSON.stringify({ enrollments, unassignedCompletions }));
      })
      .catch((error: unknown) => {
        if (!(error instanceof RollbackSignal)) throw error;

        return JSON.parse(error.message);
      });

    expect(outcome.unassignedCompletions).toBe(0);
    expect(outcome.enrollments).toEqual([
      { person: 'bothRosters', group: 'Autumn', originalRow: false, completions: 0 },
      { person: 'bothRosters', group: 'Spring', originalRow: true, completions: 1 },
      { person: 'direct', group: 'Direct', originalRow: true, completions: 1 },
      { person: 'laterRosterOnly', group: 'Autumn', originalRow: true, completions: 1 },
      { person: 'tutor', group: 'Direct', originalRow: true, completions: 1 },
      { person: 'tutor', group: 'Spring', originalRow: false, completions: 0 },
      { person: 'tutorThenStudent', group: 'Autumn', originalRow: true, completions: 1 },
      { person: 'tutorThenStudent', group: 'Spring', originalRow: false, completions: 0 }
    ]);
  });
});

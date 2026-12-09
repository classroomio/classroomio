import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  addMemberSource,
  listLiveEnrollmentRules,
  listRuleMembersToRevoke,
  listRuleProfilesToEnroll
} from '@cio/db/queries/learning-path';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('learning path enrollment rule targets (database)', () => {
  const orgId = randomUUID();
  const pathId = randomUUID();
  const suffix = orgId.slice(0, 8);
  const profileIds = { active: randomUUID(), archived: randomUUID(), deactivated: randomUUID() };
  let ruleId = '';

  async function createStudent(profileId: string, status: 'ACTIVE' | 'ARCHIVED' | 'DEACTIVATED') {
    const email = `${status.toLowerCase()}-${suffix}@rule-targets.test`;
    await db.insert(schema.user).values({ id: profileId, name: status, email, emailVerified: true });
    await db.insert(schema.profile).values({ id: profileId, fullname: status, username: `${status}-${suffix}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId, roleId: ROLE.STUDENT, email, status });
  }

  async function loadRule() {
    const [rule] = await listLiveEnrollmentRules({ ruleId });
    if (!rule) throw new Error('rule not found');

    return rule;
  }

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db
      .insert(schema.organization)
      .values({ id: orgId, name: `Rule targets ${suffix}`, siteName: `rules-${suffix}` });
    await db.insert(schema.learningPath).values({
      id: pathId,
      publicId: suffix,
      organizationId: orgId,
      name: 'Rule targets',
      slug: `rule-targets-${suffix}`,
      description: ''
    });
    await createStudent(profileIds.active, 'ACTIVE');
    await createStudent(profileIds.archived, 'ARCHIVED');
    await createStudent(profileIds.deactivated, 'DEACTIVATED');
    const [rule] = await db
      .insert(schema.learningPathEnrollmentRule)
      .values({ learningPathId: pathId, kind: 'ALL_LEARNERS' })
      .returning();
    ruleId = rule.id;
  });

  afterAll(async () => {
    await db.delete(schema.learningPathMember).where(eq(schema.learningPathMember.learningPathId, pathId));
    await db.delete(schema.learningPathEnrollmentRule).where(eq(schema.learningPathEnrollmentRule.id, ruleId));
    await db.delete(schema.learningPath).where(eq(schema.learningPath.id, pathId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    const ids = Object.values(profileIds);
    await db.delete(schema.profile).where(inArray(schema.profile.id, ids));
    await db.delete(schema.user).where(inArray(schema.user.id, ids));
  });

  it('enrolls only active org students through an all learners group', async () => {
    const targets = await listRuleProfilesToEnroll(await loadRule(), { afterProfileId: null, limit: 10 });

    expect(targets.map((target) => target.profileId)).toEqual([profileIds.active]);
  });

  it('keeps a group member who is archived after joining', async () => {
    const [member] = await db
      .insert(schema.learningPathMember)
      .values({ learningPathId: pathId, profileId: profileIds.archived, roleId: ROLE.STUDENT })
      .returning();
    await addMemberSource({ memberId: member.id, source: 'RULE', ruleId });

    expect(await listRuleMembersToRevoke(await loadRule())).toEqual([]);
  });
});

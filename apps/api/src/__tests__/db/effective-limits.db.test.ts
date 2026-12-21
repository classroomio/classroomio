import { randomUUID } from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EXTRA_ORGANIZATION_ADDON_PRODUCT_ID, EXTRA_STORAGE_ADDON_PRODUCT_ID } from '@cio/utils/plans';
import { syncOrganizationAddon } from '@api/services/organization/addon';
import {
  createOrganizationForAccount,
  deleteOrganizationFromAccount,
  getAccountOrganizationLimits
} from '@api/services/account/organizations';
import { assertStudentCapacityOrThrow } from '@api/services/organization/student-limit';
import { assertTeamMemberCapacityOrThrow } from '@api/services/organization/team-limit';
import { getOrganizationUsageLimits } from '@api/services/organization/usage-limits';
import { assertStorageCapacityOrThrow } from '@cio/core/services/assets/storage-limit';
import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { checkStudentCapacity, findCountedStudentCandidates } from '@cio/core/services/organization/student-capacity';
import { db } from '@cio/db/drizzle';
import { deleteSecondaryOrganization } from '@cio/db/queries/account';
import { insertOrgEntitlementOverride } from '@cio/db/queries/limits';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('effective limits (database)', () => {
  let parentId: string;
  let childId: string;
  let ownerId: string;
  let learnerProfileIds: string[];

  async function setPlan(planName: 'BASIC' | 'STARTER' | 'GROWTH' | 'SCALE') {
    await db.insert(schema.organizationPlan).values({ orgId: parentId, planName, isActive: true });
  }

  async function addStudents(orgId: string, howMany: number) {
    const rows = Array.from({ length: howMany }, () => ({
      organizationId: orgId,
      email: `${randomUUID()}@example.com`,
      roleId: ROLE.STUDENT,
      verified: true
    }));
    await db.insert(schema.organizationmember).values(rows);
  }

  async function createLearnerProfile(): Promise<{ id: string; email: string }> {
    const id = randomUUID();
    const email = `${id}@example.com`;
    await db.insert(schema.user).values({ id, name: 'Learner', email });
    await db.insert(schema.profile).values({ id, fullname: 'Learner', username: `learner-${id.slice(0, 8)}`, email });
    learnerProfileIds.push(id);

    return { id, email };
  }

  function addonEvent(status: string, seats: number | null = null) {
    return {
      orgId: childId,
      subscriptionId: `sub-${parentId}`,
      productId: EXTRA_ORGANIZATION_ADDON_PRODUCT_ID,
      productMetadata: { feature: 'academies', amount: '1' },
      seats,
      status,
      currentPeriodEnd: null,
      payload: {}
    };
  }

  beforeEach(async () => {
    parentId = randomUUID();
    childId = randomUUID();
    ownerId = randomUUID();
    learnerProfileIds = [];
    await db
      .insert(schema.organization)
      .values({ id: parentId, name: 'Parent', siteName: `parent-${parentId.slice(0, 8)}` });
    await db.insert(schema.organization).values({
      id: childId,
      name: 'Child',
      siteName: `child-${childId.slice(0, 8)}`,
      parentOrganizationId: parentId
    });
    await db.insert(schema.user).values({ id: ownerId, name: 'Owner', email: `${ownerId}@example.com` });
    await db.insert(schema.profile).values({
      id: ownerId,
      fullname: 'Owner',
      username: `owner-${ownerId.slice(0, 8)}`,
      email: `${ownerId}@example.com`
    });
  });

  afterEach(async () => {
    const ids = [parentId, childId];
    await db.delete(schema.organizationAddon).where(inArray(schema.organizationAddon.orgId, ids));
    await db.delete(schema.orgEntitlementOverride).where(inArray(schema.orgEntitlementOverride.orgId, ids));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, ids));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, ids));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, parentId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, [ownerId, ...learnerProfileIds]));
    await db.delete(schema.user).where(inArray(schema.user.id, [ownerId, ...learnerProfileIds]));
  });

  it('pools learners across the parent and its academies against the parent plan', async () => {
    await setPlan('BASIC');
    await addStudents(parentId, 10);
    await addStudents(childId, 10);

    await expect(checkStudentCapacity(childId, 1)).rejects.toThrow(/20-student limit/);

    const usage = await getOrganizationUsageLimits({ id: childId });

    expect(usage.students).toEqual({ used: 20, limit: 20 });
  });

  it('blocks only new learners over the limit and frees the seat when a learner is archived or removed', async () => {
    await setPlan('BASIC');
    await addStudents(parentId, 20);

    await expect(checkStudentCapacity(parentId, 1)).rejects.toThrow(/20-student limit/);

    const [first, second] = await db
      .select({ id: schema.organizationmember.id })
      .from(schema.organizationmember)
      .where(eq(schema.organizationmember.organizationId, parentId))
      .limit(2);

    await db
      .update(schema.organizationmember)
      .set({ status: 'ARCHIVED' })
      .where(eq(schema.organizationmember.id, first!.id));

    await expect(checkStudentCapacity(parentId, 1)).resolves.toMatchObject({ currentCount: 19, newCount: 20 });
    await expect(checkStudentCapacity(parentId, 2)).rejects.toThrow(/20-student limit/);

    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.id, second!.id));

    await expect(checkStudentCapacity(parentId, 2)).resolves.toMatchObject({ currentCount: 18, newCount: 20 });
  });

  it('counts a person on the team of two academies as one seat', async () => {
    await setPlan('STARTER');
    const email = `${ownerId}@example.com`;
    await db.insert(schema.organizationmember).values([
      { organizationId: parentId, profileId: ownerId, email, roleId: ROLE.ADMIN, verified: true },
      { organizationId: childId, profileId: ownerId, email, roleId: ROLE.ADMIN, verified: true }
    ]);

    const usage = await getOrganizationUsageLimits({ id: parentId });

    expect(usage.teamMembers.used).toBe(1);
    await expect(assertTeamMemberCapacityOrThrow(parentId, 1)).resolves.toBeUndefined();
    await expect(assertTeamMemberCapacityOrThrow(parentId, 2)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('counts a learner enrolled in the parent and an academy as one seat', async () => {
    await setPlan('BASIC');
    const learner = await createLearnerProfile();
    await db.insert(schema.organizationmember).values([
      { organizationId: parentId, profileId: learner.id, email: learner.email, roleId: ROLE.STUDENT, verified: true },
      { organizationId: childId, profileId: learner.id, email: learner.email, roleId: ROLE.STUDENT, verified: true }
    ]);

    const usage = await getOrganizationUsageLimits({ id: childId });

    expect(usage.students.used).toBe(1);
    await expect(checkStudentCapacity(parentId, 1)).resolves.toMatchObject({ currentCount: 1, newCount: 2 });
  });

  it('counts two different learners across the parent and an academy as two seats', async () => {
    await setPlan('BASIC');
    const first = await createLearnerProfile();
    const second = await createLearnerProfile();
    await db.insert(schema.organizationmember).values([
      { organizationId: parentId, profileId: first.id, email: first.email, roleId: ROLE.STUDENT, verified: true },
      { organizationId: childId, profileId: second.id, email: second.email, roleId: ROLE.STUDENT, verified: true }
    ]);

    const usage = await getOrganizationUsageLimits({ id: parentId });

    expect(usage.students.used).toBe(2);
  });

  it('does not count a pending learner invite to an email already counted in the account', async () => {
    await setPlan('BASIC');
    const learner = await createLearnerProfile();
    const newcomerEmail = `${randomUUID()}@example.com`;
    await db.insert(schema.organizationmember).values([
      { organizationId: parentId, profileId: learner.id, email: learner.email, roleId: ROLE.STUDENT, verified: true },
      { organizationId: childId, email: learner.email.toUpperCase(), roleId: ROLE.STUDENT, verified: false },
      { organizationId: parentId, email: newcomerEmail, roleId: ROLE.STUDENT, verified: false },
      { organizationId: childId, email: newcomerEmail.toUpperCase(), roleId: ROLE.STUDENT, verified: false }
    ]);
    await db.insert(schema.organizationInvite).values({
      organizationId: childId,
      roleId: ROLE.STUDENT,
      email: learner.email,
      tokenHash: randomUUID(),
      createdByProfileId: ownerId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    });

    const usage = await getOrganizationUsageLimits({ id: childId });

    expect(usage.students.used).toBe(2);
  });

  describe('seat checks count only people new to the account', () => {
    async function fillParentToLimit() {
      await setPlan('BASIC');
      const learner = await createLearnerProfile();
      await db.insert(schema.organizationmember).values({
        organizationId: parentId,
        profileId: learner.id,
        email: learner.email,
        roleId: ROLE.STUDENT,
        verified: true
      });
      await addStudents(parentId, 19);

      return learner;
    }

    it('lets a learner of the parent join an academy at the limit and blocks a new person', async () => {
      const learner = await fillParentToLimit();
      const newcomer = await createLearnerProfile();

      await expect(checkStudentCapacity(childId, [{ profileId: learner.id }])).resolves.toBeNull();
      await expect(checkStudentCapacity(childId, [{ email: learner.email.toUpperCase() }])).resolves.toBeNull();
      await expect(checkStudentCapacity(childId, [{ profileId: newcomer.id }])).rejects.toThrow(/20-student limit/);
      await expect(assertStudentCapacityOrThrow(childId, [{ email: 'someone-new@example.com' }])).rejects.toMatchObject(
        { statusCode: 403, code: 'UPGRADE_REQUIRED' }
      );
    });

    it('lets an existing learner join another course in the same organization at the limit', async () => {
      const learner = await fillParentToLimit();

      await expect(
        assertStudentCapacityOrThrow(parentId, [{ profileId: learner.id, email: learner.email }])
      ).resolves.toBeNull();
    });

    it('requires seats only for the new people in a mixed bulk add', async () => {
      await setPlan('BASIC');
      const learner = await createLearnerProfile();
      const firstNewcomer = await createLearnerProfile();
      const secondNewcomer = await createLearnerProfile();
      await db.insert(schema.organizationmember).values({
        organizationId: childId,
        profileId: learner.id,
        email: learner.email,
        roleId: ROLE.STUDENT,
        verified: true
      });
      await addStudents(parentId, 17);

      const batch = [
        { profileId: learner.id },
        { email: learner.email },
        { profileId: firstNewcomer.id },
        { email: firstNewcomer.email },
        { email: 'brand-new@example.com' }
      ];

      await expect(checkStudentCapacity(parentId, batch)).resolves.toMatchObject({ currentCount: 18, newCount: 20 });
      await expect(checkStudentCapacity(parentId, [...batch, { profileId: secondNewcomer.id }])).rejects.toThrow(
        /20-student limit/
      );
    });

    it('allows a pending invite for an email already counted in the account at the limit', async () => {
      const learner = await fillParentToLimit();
      const [pendingMember] = await db
        .select({ id: schema.organizationmember.id, email: schema.organizationmember.email })
        .from(schema.organizationmember)
        .where(eq(schema.organizationmember.organizationId, parentId))
        .limit(1);

      await expect(checkStudentCapacity(childId, [{ email: learner.email }])).resolves.toBeNull();
      await expect(checkStudentCapacity(childId, [{ email: pendingMember!.email }])).resolves.toBeNull();
      await expect(checkStudentCapacity(childId, [{ memberId: pendingMember!.id }])).resolves.toBeNull();
      await expect(
        findCountedStudentCandidates(childId, [{ email: learner.email }, { email: 'x@example.com' }])
      ).resolves.toEqual([true, false]);
    });

    it('does not let a stale member email borrow the seat of the learner who now owns it', async () => {
      const learner = await fillParentToLimit();
      const renamed = await createLearnerProfile();

      await expect(checkStudentCapacity(childId, [{ profileId: renamed.id, email: learner.email }])).rejects.toThrow(
        /20-student limit/
      );
    });

    it('folds a pending invite email into the profile joining with it', async () => {
      await setPlan('BASIC');
      const invitee = await createLearnerProfile();
      const workEmail = `${randomUUID()}@work.example.com`;
      await db.insert(schema.organizationmember).values({
        organizationId: parentId,
        email: workEmail,
        roleId: ROLE.STUDENT,
        verified: false
      });
      await addStudents(parentId, 19);

      await expect(checkStudentCapacity(childId, [{ profileId: invitee.id, email: workEmail }])).resolves.toBeNull();
    });

    it('takes a seat again for an archived learner who holds no other seat in the account', async () => {
      const learner = await fillParentToLimit();
      await db
        .update(schema.organizationmember)
        .set({ status: 'ARCHIVED' })
        .where(eq(schema.organizationmember.profileId, learner.id));
      await addStudents(parentId, 1);
      const [archived] = await db
        .select({ id: schema.organizationmember.id })
        .from(schema.organizationmember)
        .where(eq(schema.organizationmember.profileId, learner.id));

      await expect(checkStudentCapacity(parentId, [{ memberId: archived!.id }])).rejects.toThrow(/20-student limit/);
    });
  });

  it('raises the academy limit while an extra-organization add-on is active and drops it when it ends', async () => {
    await setPlan('GROWTH');
    await db.insert(schema.organization).values({
      id: randomUUID(),
      name: 'Third',
      siteName: `third-${parentId.slice(0, 8)}`,
      parentOrganizationId: parentId
    });

    expect((await getAccountOrganizationLimits(parentId)).canCreate).toBe(false);

    await syncOrganizationAddon(addonEvent('active', 2));

    const withAddon = await getAccountOrganizationLimits(parentId);
    expect(withAddon.allowance).toBe(5);
    expect(withAddon.canCreate).toBe(true);

    await syncOrganizationAddon(addonEvent('canceled', 2));

    const afterEnd = await getAccountOrganizationLimits(parentId);
    expect(afterEnd.allowance).toBe(3);
    expect(afterEnd.canCreate).toBe(false);
    await expect(
      createOrganizationForAccount(parentId, ownerId, { name: 'Fourth', siteName: `fourth-${parentId.slice(0, 8)}` })
    ).rejects.toMatchObject({ statusCode: 409 });

    await db.delete(schema.organization).where(eq(schema.organization.siteName, `third-${parentId.slice(0, 8)}`));
  });

  it('ignores a late event older than the stored add-on state', async () => {
    await setPlan('GROWTH');

    await syncOrganizationAddon({ ...addonEvent('canceled', 1), payload: { modified_at: '2026-06-02T00:00:00Z' } });
    await syncOrganizationAddon({ ...addonEvent('active', 1), payload: { modified_at: '2026-06-01T00:00:00Z' } });

    expect((await getAccountOrganizationLimits(parentId)).allowance).toBe(3);
  });

  it('stops counting an add-on once its paid period has ended', async () => {
    await setPlan('GROWTH');

    await syncOrganizationAddon({ ...addonEvent('active', 1), currentPeriodEnd: '2020-01-01T00:00:00Z' });

    expect((await getAccountOrganizationLimits(parentId)).allowance).toBe(3);
  });

  it('sums two extra-organization subscriptions bought one after the other', async () => {
    await setPlan('GROWTH');

    await syncOrganizationAddon(addonEvent('active', 1));
    await syncOrganizationAddon({ ...addonEvent('active', 1), subscriptionId: `sub-second-${parentId}` });

    expect((await getAccountOrganizationLimits(parentId)).allowance).toBe(5);

    await syncOrganizationAddon({ ...addonEvent('canceled', 1), subscriptionId: `sub-second-${parentId}` });

    expect((await getAccountOrganizationLimits(parentId)).allowance).toBe(4);
  });

  it('adds every active 1 TB storage add-on to the pooled storage limit and drops it when it ends', async () => {
    await setPlan('STARTER');
    const oneTerabyte = 1024 ** 4;
    const starterStorage = (await getEffectiveOrgLimits(parentId)).limits.storageBytes.planLimit;
    const storageEvent = (subscriptionId: string, status: string, seats: number | null) => ({
      ...addonEvent(status, seats),
      subscriptionId,
      productId: EXTRA_STORAGE_ADDON_PRODUCT_ID,
      productMetadata: { feature: 'storageBytes', amount: String(oneTerabyte) }
    });

    const synced = await syncOrganizationAddon(storageEvent(`sub-storage-a-${parentId}`, 'active', 2));
    await syncOrganizationAddon(storageEvent(`sub-storage-b-${parentId}`, 'active', null));

    expect(synced).toEqual({ isActive: true, limitKey: 'storageBytes', quantity: 2 });

    const [row] = await db
      .select({ orgId: schema.organizationAddon.orgId, amountPerUnit: schema.organizationAddon.amountPerUnit })
      .from(schema.organizationAddon)
      .where(eq(schema.organizationAddon.subscriptionId, `sub-storage-a-${parentId}`));

    expect(row).toEqual({ orgId: parentId, amountPerUnit: oneTerabyte });

    const withAddons = await getEffectiveOrgLimits(childId);

    expect(withAddons.limits.storageBytes).toMatchObject({
      planLimit: starterStorage,
      addonAmount: 3 * oneTerabyte,
      limit: starterStorage + 3 * oneTerabyte
    });
    expect((await getOrganizationUsageLimits({ id: childId })).storageBytes.limit).toBe(
      starterStorage + 3 * oneTerabyte
    );
    await expect(assertStorageCapacityOrThrow(childId, starterStorage + oneTerabyte)).resolves.toBeUndefined();

    await syncOrganizationAddon(storageEvent(`sub-storage-a-${parentId}`, 'canceled', 2));

    expect((await getEffectiveOrgLimits(parentId)).limits.storageBytes.addonAmount).toBe(oneTerabyte);
    await expect(assertStorageCapacityOrThrow(childId, starterStorage + 2 * oneTerabyte)).rejects.toMatchObject({
      statusCode: 403
    });
  });

  it('adds an unexpired override to the plan limit and ignores an expired one', async () => {
    await setPlan('BASIC');
    await insertOrgEntitlementOverride({
      orgId: parentId,
      limitKey: 'students',
      amount: 100,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      note: 'pilot'
    });
    await insertOrgEntitlementOverride({
      orgId: parentId,
      limitKey: 'students',
      amount: 1000,
      expiresAt: new Date(Date.now() - 86_400_000).toISOString(),
      note: 'ended'
    });

    const effective = await getEffectiveOrgLimits(childId);

    expect(effective.limits.students).toMatchObject({ planLimit: 20, overrideAmount: 100, limit: 120 });
  });

  it('counts an override without an expiry only while the account has an active paid plan', async () => {
    await setPlan('BASIC');
    await insertOrgEntitlementOverride({
      orgId: parentId,
      limitKey: 'storageBytes',
      amount: 1000,
      expiresAt: null,
      note: 'storage deal'
    });

    const onFree = await getEffectiveOrgLimits(childId);

    expect(onFree.limits.storageBytes).toMatchObject({ overrideAmount: 0 });

    await db
      .update(schema.organizationPlan)
      .set({ isActive: false })
      .where(eq(schema.organizationPlan.orgId, parentId));
    await setPlan('STARTER');

    const onStarter = await getEffectiveOrgLimits(childId);

    expect(onStarter.limits.storageBytes).toMatchObject({ overrideAmount: 1000 });
  });

  it('refuses a second add-on subscription id that belongs to another account', async () => {
    await syncOrganizationAddon(addonEvent('active'));

    await expect(syncOrganizationAddon({ ...addonEvent('active'), orgId: randomUUID() })).rejects.toBeDefined();
  });

  it('counts a pending invite to a seat holder whose member row has no email once', async () => {
    await setPlan('STARTER');
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: childId, profileId: ownerId, email: null, roleId: ROLE.ADMIN, verified: true });
    await db.insert(schema.organizationInvite).values({
      organizationId: parentId,
      roleId: ROLE.TUTOR,
      email: `${ownerId}@EXAMPLE.com`,
      tokenHash: randomUUID(),
      createdByProfileId: ownerId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    });
    await db.insert(schema.organizationmember).values({
      organizationId: parentId,
      email: `${ownerId}@example.com`,
      roleId: ROLE.TUTOR,
      verified: false
    });

    const usage = await getOrganizationUsageLimits({ id: parentId });

    expect(usage.teamMembers.used).toBe(1);
  });

  it('deletes an additional organization with its members, plans, quizzes, groups, contacts and deleted courses', async () => {
    const [childMember] = await db
      .insert(schema.organizationmember)
      .values({ organizationId: childId, profileId: ownerId, roleId: ROLE.ADMIN, verified: true })
      .returning({ id: schema.organizationmember.id });
    await db.insert(schema.organizationPlan).values([
      { orgId: childId, planName: 'BASIC', isActive: true },
      { orgId: parentId, planName: 'STARTER', isActive: true, triggeredBy: childMember!.id }
    ]);
    const [quiz] = await db
      .insert(schema.quiz)
      .values({ organizationId: childId, title: 'Quiz' })
      .returning({ id: schema.quiz.id });
    await db.insert(schema.quizPlay).values({ quizId: quiz!.id });
    const [group] = await db
      .insert(schema.group)
      .values({ name: 'Group', organizationId: childId })
      .returning({ id: schema.group.id });
    await db.insert(schema.groupmember).values({ groupId: group!.id, roleId: ROLE.TUTOR, profileId: ownerId });
    const [deletedCourse] = await db
      .insert(schema.course)
      .values({ title: 'Old course', description: 'Old course', groupId: group!.id, status: 'DELETED' })
      .returning({ id: schema.course.id });
    await db.insert(schema.lesson).values({ courseId: deletedCourse!.id, title: 'Lesson', order: 1, slug: 'lesson' });
    await db
      .insert(schema.exercise)
      .values({ courseId: deletedCourse!.id, title: 'Exercise', order: 1, slug: 'exercise' });
    const [question] = await db
      .insert(schema.communityQuestion)
      .values({ courseId: deletedCourse!.id, organizationId: childId, authorId: childMember!.id, title: 'Question' })
      .returning({ id: schema.communityQuestion.id });
    await db.insert(schema.communityAnswer).values({ questionId: question!.id, authorId: childMember!.id });
    const [post] = await db
      .insert(schema.courseNewsfeed)
      .values({ courseId: deletedCourse!.id, content: 'Post' })
      .returning({ id: schema.courseNewsfeed.id });
    await db.insert(schema.courseNewsfeedComment).values({ courseNewsfeedId: post!.id, content: 'Comment' });
    await db.insert(schema.organizationContacts).values({ organizationId: childId, email: 'lead@example.com' });
    await db.insert(schema.organizationEmaillist).values({ organizationId: childId, email: 'news@example.com' });
    await db.insert(schema.earlyAdopterClaim).values({
      tokenHash: randomUUID(),
      polarSubscriptionId: `sub-${childId}`,
      email: `${ownerId}@example.com`,
      claimedOrgId: childId,
      expiresAt: new Date(Date.now() + 60_000).toISOString()
    });

    await expect(deleteOrganizationFromAccount(parentId, childId)).resolves.toBeUndefined();

    const remainingOrgs = await db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.id, childId));
    const [parentPlan] = await db
      .select({ triggeredBy: schema.organizationPlan.triggeredBy })
      .from(schema.organizationPlan)
      .where(eq(schema.organizationPlan.orgId, parentId));
    const [claim] = await db
      .select({ id: schema.earlyAdopterClaim.id, claimedOrgId: schema.earlyAdopterClaim.claimedOrgId })
      .from(schema.earlyAdopterClaim)
      .where(eq(schema.earlyAdopterClaim.polarSubscriptionId, `sub-${childId}`));

    const remainingCourses = await db
      .select({ id: schema.course.id })
      .from(schema.course)
      .where(eq(schema.course.id, deletedCourse!.id));

    expect(remainingOrgs).toHaveLength(0);
    expect(remainingCourses).toHaveLength(0);
    expect(parentPlan?.triggeredBy).toBeNull();
    expect(claim?.claimedOrgId).toBeNull();

    await db.delete(schema.earlyAdopterClaim).where(eq(schema.earlyAdopterClaim.id, claim!.id));
  });

  it('refuses to delete an additional organization until its courses are deleted', async () => {
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: childId, profileId: ownerId, roleId: ROLE.ADMIN, verified: true });
    const [group] = await db
      .insert(schema.group)
      .values({ name: 'Group', organizationId: childId })
      .returning({ id: schema.group.id });
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Course', description: 'Course', groupId: group!.id })
      .returning({ id: schema.course.id });

    await expect(deleteOrganizationFromAccount(parentId, childId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'ORGANIZATION_HAS_COURSES'
    });

    const remainingOrgs = await db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.id, childId));
    const remainingMembers = await db
      .select({ id: schema.organizationmember.id })
      .from(schema.organizationmember)
      .where(eq(schema.organizationmember.organizationId, childId));
    const remainingGroups = await db
      .select({ id: schema.group.id })
      .from(schema.group)
      .where(eq(schema.group.organizationId, childId));

    expect(remainingOrgs).toHaveLength(1);
    expect(remainingMembers).toHaveLength(1);
    expect(remainingGroups).toHaveLength(1);

    await db.update(schema.course).set({ status: 'DELETED' }).where(eq(schema.course.id, course!.id));

    await expect(deleteOrganizationFromAccount(parentId, childId)).resolves.toBeUndefined();
  });

  it('refuses to delete the primary organization', async () => {
    await expect(deleteOrganizationFromAccount(parentId, parentId)).rejects.toMatchObject({
      statusCode: 400,
      code: 'ORGANIZATION_IS_PRIMARY'
    });
    await expect(deleteSecondaryOrganization(parentId)).resolves.toEqual({ deleted: false, reason: 'IS_PRIMARY' });
  });
});

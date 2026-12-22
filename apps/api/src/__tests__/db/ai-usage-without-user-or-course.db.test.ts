import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import {
  aggregateTokenUsageByUser,
  countRequests,
  getDailyTokenUsageHistory,
  getLearnerCourseBreakdown,
  getLearnerDailyUsage,
  getLearnerLeaderboard,
  getMonthlyTokenUsage,
  insertTokenUsageAndDrainCredits
} from '@cio/db/queries/agent';
import { createOrganization } from '@cio/db/queries/organization';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('AI usage without a user or a course (database)', () => {
  const suffix = `${Date.now()}`;
  const courseId = crypto.randomUUID();
  const since = new Date(Date.now() - 60 * 60 * 1000);
  let organizationId = '';
  let userId = '';

  const insertUsage = async (values: {
    userId: string | null;
    courseId: string | null;
    source: 'course_ai' | 'kb_ask_team' | 'kb_ask_public';
    costUnits: number;
  }) => {
    await db.insert(schema.aiTokenUsage).values({
      orgId: organizationId,
      promptTokens: 0,
      completionTokens: 0,
      model: 'test-model',
      ...values
    });
  };

  beforeAll(async () => {
    const email = `ai-usage-${suffix}@ai-usage.test`;
    const [userRow] = await db.insert(schema.user).values({ name: 'Usage', email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: 'Usage', username: `usage-${suffix}`, email });
    userId = userRow.id;

    const organization = await createOrganization({ name: `ai-usage-${suffix}` });
    organizationId = organization.id;

    await insertUsage({ userId, courseId, source: 'course_ai', costUnits: 100 });
    await insertUsage({ userId, courseId: null, source: 'kb_ask_team', costUnits: 30 });
    await insertUsage({ userId: null, courseId: null, source: 'kb_ask_public', costUnits: 20 });
    await db.insert(schema.aiTutorMessageCount).values({
      orgId: organizationId,
      userId,
      periodStart: since.toISOString().slice(0, 7) + '-01',
      messageCount: 1
    });
  });

  afterAll(async () => {
    await db.delete(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, organizationId));
    await db.delete(schema.aiCreditBalance).where(eq(schema.aiCreditBalance.orgId, organizationId));
    await db.delete(schema.aiTutorMessageCount).where(eq(schema.aiTutorMessageCount.orgId, organizationId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    await db.delete(schema.profile).where(eq(schema.profile.id, userId));
    await db.delete(schema.user).where(eq(schema.user.id, userId));
  });

  it('counts anonymous and course-less usage in the organization totals', async () => {
    const monthly = await getMonthlyTokenUsage(organizationId, since);
    const history = await getDailyTokenUsageHistory(organizationId, since);
    const requests = await countRequests(organizationId, since);

    expect(monthly).toBe(150);
    expect(history.reduce((sum, day) => sum + day.tokens, 0)).toBe(150);
    expect(requests).toBe(3);
  });

  it("leaves anonymous usage out of the team leaderboard and keeps the asker's Ask usage", async () => {
    const rows = await aggregateTokenUsageByUser(organizationId, since);

    expect(rows).toEqual([expect.objectContaining({ userId, tokens: 130, requests: 2 })]);
  });

  it('keeps tutor analytics to course usage', async () => {
    const daily = await getLearnerDailyUsage(organizationId, userId, since);
    const breakdown = await getLearnerCourseBreakdown(organizationId, userId, since);
    const leaderboard = await getLearnerLeaderboard(organizationId, { periodStart: since });

    expect(daily.reduce((sum, day) => sum + day.tokens, 0)).toBe(100);
    expect(breakdown).toEqual([expect.objectContaining({ courseId, tokens: 100 })]);
    expect(leaderboard.rows).toEqual([expect.objectContaining({ userId, tokens: 100 })]);
  });

  it('records anonymous usage and drains purchased credits once the allowance is spent', async () => {
    await db.insert(schema.aiCreditBalance).values({ orgId: organizationId, balance: 50 });

    await insertTokenUsageAndDrainCredits({
      orgId: organizationId,
      accountOrgIds: [organizationId],
      creditOrgId: organizationId,
      userId: null,
      courseId: null,
      source: 'kb_ask_public',
      promptTokens: 10,
      completionTokens: 10,
      costUnits: 20,
      model: 'test-model',
      planAllowance: 0,
      since
    });

    const [balance] = await db
      .select({ balance: schema.aiCreditBalance.balance })
      .from(schema.aiCreditBalance)
      .where(eq(schema.aiCreditBalance.orgId, organizationId));
    const publicRows = await db
      .select({ userId: schema.aiTokenUsage.userId, courseId: schema.aiTokenUsage.courseId })
      .from(schema.aiTokenUsage)
      .where(and(eq(schema.aiTokenUsage.orgId, organizationId), eq(schema.aiTokenUsage.source, 'kb_ask_public')));

    expect(balance.balance).toBe(30);
    expect(publicRows).toContainEqual({ userId: null, courseId: null });
  });
});

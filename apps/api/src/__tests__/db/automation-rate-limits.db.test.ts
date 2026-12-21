import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';

import { reserveMcpAutomationUsage } from '@api/services/organization/automation-usage';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { GROWTH_API_REQUESTS_PER_MINUTE, SCALE_API_REQUESTS_PER_MINUTE } from '@cio/utils/plans';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const rateLimited = { statusCode: 429, code: 'AUTOMATION_RATE_LIMIT_EXCEEDED' };

describe.skipIf(!shouldRun)('public API rate limits per plan (database)', () => {
  const organizationIds: string[] = [];
  const userIds: string[] = [];

  async function createOrganizationWithPlan(planName: 'GROWTH' | 'SCALE') {
    const label = `rate-limit-${randomUUID()}`;
    const [organization] = await db.insert(schema.organization).values({ name: label }).returning();
    const [user] = await db
      .insert(schema.user)
      .values({ name: label, email: `${label}@example.com`, emailVerified: true })
      .returning();

    await db.insert(schema.profile).values({ id: user!.id, fullname: label, username: label });
    await db
      .insert(schema.organizationPlan)
      .values({ orgId: organization!.id, planName, isActive: true, provider: 'polar' });

    organizationIds.push(organization!.id);
    userIds.push(user!.id);

    return { organizationId: organization!.id, profileId: user!.id };
  }

  async function createKey(organizationId: string, createdByProfileId: string, type: 'api' | 'mcp') {
    const label = `rate-limit-key-${randomUUID()}`;
    const [key] = await db
      .insert(schema.organizationApiKey)
      .values({
        organizationId,
        createdByProfileId,
        type,
        label,
        secretPrefix: label.slice(0, 32),
        secretHash: label
      })
      .returning();

    return key!;
  }

  async function seedUsage(
    organizationId: string,
    organizationApiKeyId: string,
    type: 'api' | 'mcp',
    category: 'read' | 'write',
    rows: number
  ) {
    await db.insert(schema.organizationAutomationUsage).values(
      Array.from({ length: rows }, () => ({
        organizationId,
        organizationApiKeyId,
        type,
        category,
        action: 'seeded',
        creditsConsumed: 0,
        createdAt: new Date().toISOString()
      }))
    );
  }

  async function createKeyWithUsage(planName: 'GROWTH' | 'SCALE', type: 'api' | 'mcp', rows: number) {
    const { organizationId, profileId } = await createOrganizationWithPlan(planName);
    const key = await createKey(organizationId, profileId, type);
    await seedUsage(organizationId, key.id, type, 'read', rows);

    return key;
  }

  afterEach(async () => {
    for (const organizationId of organizationIds.splice(0)) {
      await db
        .delete(schema.organizationAutomationUsage)
        .where(eq(schema.organizationAutomationUsage.organizationId, organizationId));
      await db.delete(schema.organizationApiKey).where(eq(schema.organizationApiKey.organizationId, organizationId));
      await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, organizationId));
      await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    }
    for (const userId of userIds.splice(0)) {
      await db.delete(schema.profile).where(eq(schema.profile.id, userId));
      await db.delete(schema.user).where(eq(schema.user.id, userId));
    }
  });

  it('keeps a Growth API key under its 100 requests per minute', async () => {
    const withinLimit = await createKeyWithUsage('GROWTH', 'api', GROWTH_API_REQUESTS_PER_MINUTE - 1);
    await expect(reserveMcpAutomationUsage(withinLimit, 'read', 'pending GET')).resolves.toEqual(expect.any(String));

    const atLimit = await createKeyWithUsage('GROWTH', 'api', GROWTH_API_REQUESTS_PER_MINUTE);
    await expect(reserveMcpAutomationUsage(atLimit, 'read', 'pending GET')).rejects.toMatchObject(rateLimited);
  });

  it('lets a Scale API key past 100 requests and stops it at 1,000', async () => {
    const pastGrowth = await createKeyWithUsage('SCALE', 'api', GROWTH_API_REQUESTS_PER_MINUTE);
    await expect(reserveMcpAutomationUsage(pastGrowth, 'read', 'pending GET')).resolves.toEqual(expect.any(String));

    const atLimit = await createKeyWithUsage('SCALE', 'api', SCALE_API_REQUESTS_PER_MINUTE);
    await expect(reserveMcpAutomationUsage(atLimit, 'read', 'pending GET')).rejects.toMatchObject(rateLimited);
  });

  it('limits an MCP key at the same plan allowance it already had', async () => {
    const atLimit = await createKeyWithUsage('GROWTH', 'mcp', GROWTH_API_REQUESTS_PER_MINUTE);
    await expect(reserveMcpAutomationUsage(atLimit, 'read', 'pending POST')).rejects.toMatchObject(rateLimited);
  });

  it('counts reads and writes against their own plan buckets', async () => {
    const key = await createKeyWithUsage('GROWTH', 'api', GROWTH_API_REQUESTS_PER_MINUTE);

    await expect(reserveMcpAutomationUsage(key, 'write', 'pending POST')).resolves.toEqual(expect.any(String));
  });
});

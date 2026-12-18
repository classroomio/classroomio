import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createOrganizationCanRemoveBrandingResolver,
  getOrganizationCanRemoveBranding
} from '@cio/db/queries/organization/branding';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type BrandingPlan = 'BASIC' | 'STARTER' | 'EARLY_ADOPTER' | 'GROWTH' | 'SCALE' | 'ENTERPRISE';

describe.skipIf(!shouldRun)('getOrganizationCanRemoveBranding (database)', () => {
  let primaryId: string;
  let childId: string;

  async function setPlan(orgId: string, planName: BrandingPlan) {
    await db.insert(schema.organizationPlan).values({ orgId, planName, isActive: true });
  }

  beforeEach(async () => {
    primaryId = randomUUID();
    childId = randomUUID();
    await db.insert(schema.organization).values({ id: primaryId, name: `Primary ${primaryId.slice(0, 8)}` });
    await db.insert(schema.organization).values({
      id: childId,
      name: `Child ${childId.slice(0, 8)}`,
      parentOrganizationId: primaryId
    });
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    const orgIds = [primaryId, childId];
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, orgIds));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, primaryId));
  });

  it('keeps ClassroomIO branding for an org without a plan', async () => {
    await expect(getOrganizationCanRemoveBranding(primaryId)).resolves.toBe(false);
  });

  it('keeps ClassroomIO branding on Starter', async () => {
    await setPlan(primaryId, 'STARTER');

    await expect(getOrganizationCanRemoveBranding(primaryId)).resolves.toBe(false);
  });

  it.each(['EARLY_ADOPTER', 'GROWTH', 'SCALE', 'ENTERPRISE'] as const)('removes branding on %s', async (planName) => {
    await setPlan(primaryId, planName);

    await expect(getOrganizationCanRemoveBranding(primaryId)).resolves.toBe(true);
  });

  it("lets a child organization inherit its parent's Growth plan", async () => {
    await setPlan(primaryId, 'GROWTH');

    await expect(getOrganizationCanRemoveBranding(childId)).resolves.toBe(true);
  });

  it('keeps branding on a child of a Starter organization', async () => {
    await setPlan(primaryId, 'STARTER');

    await expect(getOrganizationCanRemoveBranding(childId)).resolves.toBe(false);
  });

  it('removes branding on self-hosted deployments regardless of plan', async () => {
    vi.stubEnv('PUBLIC_IS_SELFHOSTED', 'true');

    await expect(getOrganizationCanRemoveBranding(primaryId)).resolves.toBe(true);
  });

  it('resolves each organization once per resolver', async () => {
    await setPlan(primaryId, 'GROWTH');
    const resolveCanRemoveBranding = createOrganizationCanRemoveBrandingResolver();

    await expect(resolveCanRemoveBranding(primaryId)).resolves.toBe(true);
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, primaryId));

    await expect(resolveCanRemoveBranding(primaryId)).resolves.toBe(true);
    await expect(createOrganizationCanRemoveBrandingResolver()(primaryId)).resolves.toBe(false);
  });
});

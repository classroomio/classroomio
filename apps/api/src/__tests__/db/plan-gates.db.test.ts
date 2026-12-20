import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { orgHasCertificatesEnabled } from '@api/services/course/certificate-plan';
import { orgCanUseCustomDomain } from '@api/services/org/domain';
import {
  assertOrganizationAutomationKeyCreationAllowed,
  assertPublicApiAllowed
} from '@api/services/organization/automation-usage';
import { createSsoConnection } from '@api/services/organization/sso';
import { createTokenAuthConfig } from '@api/services/organization/token-auth';
import { assertWebhooksAllowed } from '@api/services/webhook/webhook';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { AUTOMATION_TYPE } from '@cio/utils/plans';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const PLANS = ['BASIC', 'EARLY_ADOPTER', 'STARTER', 'GROWTH', 'SCALE', 'ENTERPRISE'] as const;

type PlanName = (typeof PLANS)[number];

type GateExpectation = {
  publicApi: boolean;
  customDomain: boolean;
  certificates: boolean;
  sso: boolean;
};

const EXPECTED_GATES: Record<PlanName, GateExpectation> = {
  BASIC: { publicApi: false, customDomain: false, certificates: false, sso: false },
  EARLY_ADOPTER: { publicApi: true, customDomain: true, certificates: true, sso: false },
  STARTER: { publicApi: false, customDomain: false, certificates: true, sso: false },
  GROWTH: { publicApi: true, customDomain: true, certificates: true, sso: false },
  SCALE: { publicApi: true, customDomain: true, certificates: true, sso: false },
  ENTERPRISE: { publicApi: true, customDomain: true, certificates: true, sso: true }
};

const upgradeRequired = { statusCode: 403, code: 'UPGRADE_REQUIRED' };

describe.skipIf(!shouldRun)('plan gates per plan (database)', () => {
  let orgId: string;

  async function setPlan(planName: PlanName) {
    await db.insert(schema.organizationPlan).values({ orgId, planName, isActive: true, provider: 'polar' });
  }

  beforeEach(async () => {
    orgId = randomUUID();
    await db.insert(schema.organization).values({ id: orgId, name: `Plan gates ${orgId.slice(0, 8)}` });
  });

  afterEach(async () => {
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
  });

  describe.each(PLANS)('%s', (planName) => {
    const expected = EXPECTED_GATES[planName];

    beforeEach(async () => {
      await setPlan(planName);
    });

    it(`${expected.publicApi ? 'allows' : 'denies'} the public API, MCP API keys and API key creation`, async () => {
      if (expected.publicApi) {
        await expect(assertPublicApiAllowed(orgId)).resolves.toBe(planName);
        await expect(
          assertOrganizationAutomationKeyCreationAllowed(orgId, AUTOMATION_TYPE.API)
        ).resolves.toBeUndefined();

        return;
      }

      await expect(assertPublicApiAllowed(orgId)).rejects.toMatchObject(upgradeRequired);
      await expect(assertOrganizationAutomationKeyCreationAllowed(orgId, AUTOMATION_TYPE.API)).rejects.toMatchObject(
        upgradeRequired
      );
    });

    it(`${expected.publicApi ? 'allows' : 'denies'} webhooks`, async () => {
      if (expected.publicApi) {
        await expect(assertWebhooksAllowed(orgId)).resolves.toBeUndefined();

        return;
      }

      await expect(assertWebhooksAllowed(orgId)).rejects.toMatchObject(upgradeRequired);
    });

    it(`${expected.customDomain ? 'allows' : 'denies'} a custom domain`, async () => {
      expect(await orgCanUseCustomDomain(orgId)).toBe(expected.customDomain);
    });

    it(`${expected.certificates ? 'allows' : 'denies'} certificates`, async () => {
      expect(await orgHasCertificatesEnabled(orgId)).toBe(expected.certificates);
    });

    it.skipIf(expected.sso)('denies SSO and token auth', async () => {
      const authApi = { registerSSOProvider: async () => ({}) };

      await expect(
        createSsoConnection(orgId, { provider: 'OIDC' } as never, randomUUID(), authApi)
      ).rejects.toMatchObject(upgradeRequired);
      await expect(createTokenAuthConfig(orgId, randomUUID())).rejects.toMatchObject(upgradeRequired);
    });
  });

  it('treats an org with no active plan as free', async () => {
    await expect(assertPublicApiAllowed(orgId)).rejects.toMatchObject(upgradeRequired);
    expect(await orgCanUseCustomDomain(orgId)).toBe(false);
    expect(await orgHasCertificatesEnabled(orgId)).toBe(false);
  });
});

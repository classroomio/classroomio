import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  activateOrganizationPlan,
  cancelOrganizationPlan,
  createOrganizationPlan,
  markOrganizationPlanPastDue
} from '@cio/db/queries/organization';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const OLD_EVENT_AT = '2026-11-10T14:21:07.123456Z';
const REVOKED_EVENT_AT = '2026-11-20T09:00:00.000001Z';
const NEWER_EVENT_AT = '2026-12-10T14:21:07.654321Z';

function rawEvent(status: string, modifiedAt: string, subscriptionId: string) {
  return { id: subscriptionId, status, modified_at: modifiedAt };
}

describe.skipIf(!shouldRun)('organization plan stale subscription events (database)', () => {
  let orgId: string;
  let subscriptionId: string;

  async function readPlan() {
    const [plan] = await db
      .select()
      .from(schema.organizationPlan)
      .where(eq(schema.organizationPlan.subscriptionId, subscriptionId));

    return plan;
  }

  beforeEach(async () => {
    orgId = randomUUID();
    subscriptionId = `sub_${randomUUID()}`;
    await db.insert(schema.organization).values({ id: orgId, name: `Plan test ${orgId.slice(0, 8)}` });
  });

  afterEach(async () => {
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
  });

  async function createRevokedPlan() {
    await createOrganizationPlan({
      orgId,
      planName: 'EARLY_ADOPTER',
      subscriptionId,
      isActive: true,
      provider: 'polar',
      payload: rawEvent('active', OLD_EVENT_AT, subscriptionId)
    });
    await cancelOrganizationPlan(subscriptionId, rawEvent('revoked', REVOKED_EVENT_AT, subscriptionId));
  }

  it('ignores an older active event after the subscription was revoked', async () => {
    await createRevokedPlan();

    await activateOrganizationPlan(subscriptionId, rawEvent('active', OLD_EVENT_AT, subscriptionId));

    const plan = await readPlan();

    expect(plan.isActive).toBe(false);
    expect(plan.deactivatedAt).not.toBeNull();
  });

  it('applies a newer active event after the subscription was revoked', async () => {
    await createRevokedPlan();

    await activateOrganizationPlan(subscriptionId, rawEvent('active', NEWER_EVENT_AT, subscriptionId));

    const plan = await readPlan();

    expect(plan.isActive).toBe(true);
    expect(plan.deactivatedAt).toBeNull();
  });

  it('applies the same event again with microsecond precision', async () => {
    await createOrganizationPlan({
      orgId,
      planName: 'EARLY_ADOPTER',
      subscriptionId,
      isActive: false,
      provider: 'polar',
      payload: rawEvent('active', OLD_EVENT_AT, subscriptionId)
    });

    await activateOrganizationPlan(subscriptionId, rawEvent('active', OLD_EVENT_AT, subscriptionId));

    const plan = await readPlan();

    expect(plan.isActive).toBe(true);
  });

  it('compares a raw event against a payload stored in camelCase', async () => {
    await createOrganizationPlan({
      orgId,
      planName: 'EARLY_ADOPTER',
      subscriptionId,
      isActive: false,
      provider: 'polar',
      payload: { id: subscriptionId, status: 'revoked', modifiedAt: REVOKED_EVENT_AT }
    });

    await activateOrganizationPlan(subscriptionId, rawEvent('active', OLD_EVENT_AT, subscriptionId));
    expect((await readPlan()).isActive).toBe(false);

    await activateOrganizationPlan(subscriptionId, rawEvent('active', NEWER_EVENT_AT, subscriptionId));
    expect((await readPlan()).isActive).toBe(true);
  });

  it('applies an event that carries no timestamp', async () => {
    await createOrganizationPlan({
      orgId,
      planName: 'EARLY_ADOPTER',
      subscriptionId,
      isActive: false,
      provider: 'polar',
      payload: rawEvent('revoked', REVOKED_EVENT_AT, subscriptionId)
    });

    await activateOrganizationPlan(subscriptionId, { id: subscriptionId, status: 'active' });

    expect((await readPlan()).isActive).toBe(true);
  });

  it('ignores an older past-due event', async () => {
    await createOrganizationPlan({
      orgId,
      planName: 'EARLY_ADOPTER',
      subscriptionId,
      isActive: true,
      provider: 'polar',
      payload: rawEvent('active', NEWER_EVENT_AT, subscriptionId)
    });

    await markOrganizationPlanPastDue(subscriptionId, rawEvent('past_due', OLD_EVENT_AT, subscriptionId));

    expect((await readPlan()).paymentFailedAt).toBeNull();
  });
});

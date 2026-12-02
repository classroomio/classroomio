import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getOrgCourses } from '@cio/db/queries/course';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('org courses pricing filter (database)', () => {
  const orgId = randomUUID();
  const siteName = `pricing-${orgId.slice(0, 8)}`;
  let groupId: string;
  let paymentOnZeroCostId: string;
  let paymentOffPositiveCostId: string;
  let noFlagZeroCostId: string;
  let noFlagPositiveCostId: string;
  let unpublishedPaidId: string;

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Pricing test ${siteName}`, siteName });
    const [group] = await db.insert(schema.group).values({ name: 'Pricing test', organizationId: orgId }).returning();
    groupId = group.id;

    async function insertCourse(title: string, values: Partial<typeof schema.course.$inferInsert>) {
      const [row] = await db
        .insert(schema.course)
        .values({
          title,
          description: '',
          groupId: group.id,
          slug: `${siteName}-${title.toLowerCase().replace(/\s+/g, '-')}`,
          isPublished: true,
          status: 'ACTIVE',
          ...values
        })
        .returning();

      return row.id;
    }

    paymentOnZeroCostId = await insertCourse('Payment on zero cost', { cost: 0, metadata: { paymentEnabled: true } });
    paymentOffPositiveCostId = await insertCourse('Payment off positive cost', {
      cost: 4900,
      metadata: { paymentEnabled: false }
    });
    noFlagZeroCostId = await insertCourse('No flag zero cost', { cost: 0, metadata: {} });
    noFlagPositiveCostId = await insertCourse('No flag positive cost', { cost: 3000, metadata: {} });
    unpublishedPaidId = await insertCourse('Unpublished paid', {
      cost: 1000,
      metadata: { paymentEnabled: true },
      isPublished: false
    });
  });

  afterAll(async () => {
    await db.delete(schema.course).where(eq(schema.course.groupId, groupId));
    await db.delete(schema.group).where(eq(schema.group.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
  });

  function idsOf(result: Awaited<ReturnType<typeof getOrgCourses>>) {
    return result.items.map((course) => course.id).sort();
  }

  it('treats an explicit payment flag as paid even when the cost is zero', async () => {
    const paid = await getOrgCourses({ orgId, pricing: 'paid' });

    expect(idsOf(paid)).toContain(paymentOnZeroCostId);
  });

  it('treats an explicit payment-off flag as free even when the cost is positive', async () => {
    const free = await getOrgCourses({ orgId, pricing: 'free' });
    const paid = await getOrgCourses({ orgId, pricing: 'paid' });

    expect(idsOf(free)).toContain(paymentOffPositiveCostId);
    expect(idsOf(paid)).not.toContain(paymentOffPositiveCostId);
  });

  it('falls back to the cost when the payment flag was never set', async () => {
    const free = await getOrgCourses({ orgId, pricing: 'free' });
    const paid = await getOrgCourses({ orgId, pricing: 'paid' });

    expect(idsOf(free)).toContain(noFlagZeroCostId);
    expect(idsOf(paid)).toContain(noFlagPositiveCostId);
  });

  it('splits every course into exactly one of free and paid', async () => {
    const all = await getOrgCourses({ orgId });
    const free = await getOrgCourses({ orgId, pricing: 'free' });
    const paid = await getOrgCourses({ orgId, pricing: 'paid' });

    expect(idsOf(free)).toEqual([paymentOffPositiveCostId, noFlagZeroCostId].sort());
    expect(idsOf(paid)).toEqual([paymentOnZeroCostId, noFlagPositiveCostId, unpublishedPaidId].sort());
    expect(free.total + paid.total).toBe(all.total);
  });

  it('counts only the filtered courses in totals across pages', async () => {
    const firstPage = await getOrgCourses({ orgId, pricing: 'paid', limit: 2, page: 1 });
    const secondPage = await getOrgCourses({ orgId, pricing: 'paid', limit: 2, page: 2 });

    expect(firstPage.total).toBe(3);
    expect(firstPage.totalPages).toBe(2);
    expect(firstPage.items).toHaveLength(2);
    expect(secondPage.total).toBe(3);
    expect(secondPage.items).toHaveLength(1);
    expect([...firstPage.items, ...secondPage.items].map((course) => course.id).sort()).toEqual(
      [paymentOnZeroCostId, noFlagPositiveCostId, unpublishedPaidId].sort()
    );
  });

  it('combines with the published status filter', async () => {
    const publishedPaid = await getOrgCourses({ orgId, pricing: 'paid', publishedStatus: 'published' });
    const unpublishedPaid = await getOrgCourses({ orgId, pricing: 'paid', publishedStatus: 'unpublished' });

    expect(idsOf(publishedPaid)).toEqual([paymentOnZeroCostId, noFlagPositiveCostId].sort());
    expect(idsOf(unpublishedPaid)).toEqual([unpublishedPaidId]);
  });
});

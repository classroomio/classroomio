import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import type { TNewMigrationRun } from '@cio/db/types';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

const isUniqueViolation = (error: unknown) => {
  const cause = (error as { cause?: { code?: string } }).cause;

  return (cause?.code ?? (error as { code?: string }).code) === '23505';
};

describe('migration tables (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgIds = [randomUUID(), randomUUID()];
  const [orgId, otherOrgId] = orgIds as [string, string];

  const newRun = (organizationId: string, overrides: Partial<TNewMigrationRun> = {}): TNewMigrationRun => ({
    organizationId,
    channel: 'public_api',
    sourceSystem: `moodle-${runId}`,
    inputKind: 'package_json',
    ...overrides
  });

  const expectUniqueViolation = async (insert: Promise<unknown>) => {
    const error = await insert.then(
      () => null,
      (caught: unknown) => caught
    );
    expect(isUniqueViolation(error)).toBe(true);
  };

  beforeAll(async () => {
    await db
      .insert(schema.organization)
      .values(orgIds.map((id, index) => ({ id, name: `migration-${index}`, siteName: `migration-${index}-${runId}` })));
  });

  afterAll(async () => {
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
  });

  it('blocks a second active run for the same source, and allows one once the first finishes', async () => {
    const [first] = await db.insert(schema.migrationRun).values(newRun(orgId)).returning();

    await expectUniqueViolation(db.insert(schema.migrationRun).values(newRun(orgId, { status: 'QUEUED' })));

    const [otherSource] = await db
      .insert(schema.migrationRun)
      .values(newRun(orgId, { sourceSystem: `canvas-${runId}` }))
      .returning();
    const [otherOrg] = await db.insert(schema.migrationRun).values(newRun(otherOrgId)).returning();
    expect(otherSource).toBeDefined();
    expect(otherOrg).toBeDefined();

    await db.update(schema.migrationRun).set({ status: 'SUCCEEDED' }).where(eq(schema.migrationRun.id, first!.id));
    const [next] = await db
      .insert(schema.migrationRun)
      .values(newRun(orgId, { status: 'RUNNING' }))
      .returning();
    expect(next!.launchStatus).toBe('NOT_LAUNCHED');
  });

  it('keeps idempotency keys unique per organization', async () => {
    const idempotencyKey = `key-${runId}`;
    await db
      .insert(schema.migrationRun)
      .values(newRun(orgId, { sourceSystem: `key-a-${runId}`, status: 'FAILED', idempotencyKey }));

    await expectUniqueViolation(
      db
        .insert(schema.migrationRun)
        .values(newRun(orgId, { sourceSystem: `key-b-${runId}`, status: 'FAILED', idempotencyKey }))
    );

    const [otherOrg] = await db
      .insert(schema.migrationRun)
      .values(newRun(otherOrgId, { sourceSystem: `key-a-${runId}`, status: 'FAILED', idempotencyKey }))
      .returning();
    expect(otherOrg).toBeDefined();
  });

  it('maps each source item once per organization and keeps the map when its run is deleted', async () => {
    const [run] = await db
      .insert(schema.migrationRun)
      .values(newRun(orgId, { sourceSystem: `map-${runId}`, status: 'SUCCEEDED' }))
      .returning();
    const mapRow = {
      organizationId: orgId,
      sourceSystem: `map-${runId}`,
      sourceKind: 'course' as const,
      sourceId: '42',
      targetKind: 'course' as const,
      targetId: randomUUID(),
      lastRunId: run!.id
    };
    const [row] = await db.insert(schema.migrationSourceMap).values(mapRow).returning();

    await expectUniqueViolation(db.insert(schema.migrationSourceMap).values(mapRow));
    await db.insert(schema.migrationSourceMap).values({ ...mapRow, organizationId: otherOrgId, lastRunId: null });

    await db.delete(schema.migrationRun).where(eq(schema.migrationRun.id, run!.id));
    const [kept] = await db.select().from(schema.migrationSourceMap).where(eq(schema.migrationSourceMap.id, row!.id));
    expect(kept!.lastRunId).toBeNull();
  });
});

import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import {
  setImportedCourseSlug,
  createMigrationRun,
  getMigrationRun,
  getMigrationRunByIdempotencyKey,
  getMigrationSourceMaps,
  getMigrationSourceMapsByTarget,
  listMigrationRuns,
  requestMigrationRunCancel,
  updateMigrationRun,
  upsertMigrationSourceMap
} from '@cio/db/queries/migration';
import type { TMigrationRun } from '@cio/db/types';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

describe('migration queries (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgId = randomUUID();
  const otherOrgId = randomUUID();
  const sourceSystem = `moodle-${runId}`;
  const targetId = randomUUID();
  let run: TMigrationRun;
  let otherRun: TMigrationRun;

  const mapEntry = (overrides: Partial<Parameters<typeof upsertMigrationSourceMap>[1]> = {}) => ({
    sourceSystem,
    sourceKind: 'course' as const,
    sourceId: '42',
    targetKind: 'course' as const,
    targetId,
    contentHash: 'hash-1',
    runId: run.id,
    ...overrides
  });

  beforeAll(async () => {
    await db.insert(schema.organization).values([
      { id: orgId, name: 'migration-queries', siteName: `migration-queries-${runId}` },
      { id: otherOrgId, name: 'migration-queries-other', siteName: `migration-queries-other-${runId}` }
    ]);
    run = await createMigrationRun({
      organizationId: orgId,
      channel: 'public_api',
      sourceSystem,
      inputKind: 'package_json',
      idempotencyKey: `key-${runId}`
    });
    otherRun = await createMigrationRun({
      organizationId: otherOrgId,
      channel: 'mcp',
      sourceSystem,
      inputKind: 'package_json',
      idempotencyKey: `key-${runId}`
    });
    await upsertMigrationSourceMap(orgId, mapEntry());
  });

  afterAll(async () => {
    await db.delete(schema.course).where(eq(schema.course.description, `migration-queries-${runId}`));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgId, otherOrgId]));
  });

  describe('runs', () => {
    it('finds a run only in its own organization', async () => {
      expect((await getMigrationRun(orgId, run.id))?.id).toBe(run.id);
      expect(await getMigrationRun(otherOrgId, run.id)).toBeNull();
      expect((await getMigrationRunByIdempotencyKey(otherOrgId, `key-${runId}`))?.id).toBe(otherRun.id);
      expect((await listMigrationRuns(otherOrgId, { limit: 10 })).map((row) => row.id)).toEqual([otherRun.id]);
    });

    it('refuses a second active run for the source and a reused idempotency key with 409', async () => {
      const values = { organizationId: orgId, channel: 'dashboard' as const, inputKind: 'moodle' as const };

      await expect(createMigrationRun({ ...values, sourceSystem })).rejects.toMatchObject({
        statusCode: 409,
        errorCode: 'MIGRATION_RUN_ACTIVE'
      });
      await expect(
        createMigrationRun({ ...values, sourceSystem: `other-${runId}`, idempotencyKey: `key-${runId}` })
      ).rejects.toMatchObject({ statusCode: 409, errorCode: 'IDEMPOTENCY_KEY_REUSED' });
    });

    it('does not update or cancel a run from another organization', async () => {
      expect(await updateMigrationRun(otherOrgId, run.id, { status: 'FAILED' })).toBeNull();
      expect(await requestMigrationRunCancel(otherOrgId, run.id)).toBeNull();

      const unchanged = await getMigrationRun(orgId, run.id);
      expect(unchanged?.status).toBe('ANALYZING');
      expect(unchanged?.cancelRequestedAt).toBeNull();
    });

    it('changes status only from the expected statuses', async () => {
      expect(await updateMigrationRun(orgId, run.id, { status: 'RUNNING' }, { from: ['QUEUED'] })).toBeNull();

      const analyzed = await updateMigrationRun(orgId, run.id, { status: 'ANALYZED' }, { from: ['ANALYZING'] });
      expect(analyzed?.status).toBe('ANALYZED');
      expect(analyzed!.updatedAt >= run.updatedAt).toBe(true);
    });

    it('cancels an unfinished run once', async () => {
      const [finished] = await db
        .insert(schema.migrationRun)
        .values({
          organizationId: orgId,
          channel: 'public_api',
          sourceSystem: `done-${runId}`,
          inputKind: 'package_json',
          status: 'SUCCEEDED'
        })
        .returning();

      expect(await requestMigrationRunCancel(orgId, finished!.id)).toBeNull();
      expect((await requestMigrationRunCancel(orgId, run.id))?.cancelRequestedAt).not.toBeNull();
      expect(await requestMigrationRunCancel(orgId, run.id)).toBeNull();
    });
  });

  describe('source map', () => {
    it('finds map rows only in their own organization', async () => {
      const source = { sourceSystem, sourceKind: 'course' as const, sourceIds: ['42'] };
      const target = { targetKind: 'course' as const, targetIds: [targetId] };

      expect(await getMigrationSourceMaps(orgId, source)).toHaveLength(1);
      expect(await getMigrationSourceMaps(otherOrgId, source)).toEqual([]);
      expect(await getMigrationSourceMapsByTarget(orgId, target)).toHaveLength(1);
      expect(await getMigrationSourceMapsByTarget(otherOrgId, target)).toEqual([]);
    });

    it('updates the existing row on a re-run instead of adding one', async () => {
      const newTarget = randomUUID();
      const row = await upsertMigrationSourceMap(orgId, mapEntry({ targetId: newTarget, contentHash: 'hash-2' }));

      expect(row).toMatchObject({ targetId: newTarget, contentHash: 'hash-2', lastRunId: run.id });
      expect(
        await getMigrationSourceMaps(orgId, { sourceSystem, sourceKind: 'course', sourceIds: ['42'] })
      ).toHaveLength(1);
      await upsertMigrationSourceMap(orgId, mapEntry());
    });

    it('refuses a run from another organization and writes nothing', async () => {
      await expect(upsertMigrationSourceMap(orgId, mapEntry({ sourceId: '43', runId: otherRun.id }))).rejects.toThrow(
        'Migration run not found in this organization'
      );
      await expect(
        upsertMigrationSourceMap(orgId, mapEntry({ targetId: randomUUID(), runId: otherRun.id }))
      ).rejects.toThrow('Migration run not found in this organization');

      const rows = await db
        .select()
        .from(schema.migrationSourceMap)
        .where(eq(schema.migrationSourceMap.organizationId, orgId));
      expect(rows.map((row) => [row.sourceId, row.targetId, row.lastRunId])).toEqual([['42', targetId, run.id]]);
    });

    it("refuses a run from another organization inside the caller's transaction, which stays usable", async () => {
      const written = await db.transaction(async (tx) => {
        await expect(
          upsertMigrationSourceMap(orgId, mapEntry({ sourceId: '44', runId: otherRun.id }), tx)
        ).rejects.toThrow('Migration run not found in this organization');

        return upsertMigrationSourceMap(orgId, mapEntry({ sourceId: '45' }), tx);
      });

      expect(written).toMatchObject({ sourceId: '45', lastRunId: run.id });
      const ids = (
        await db.select().from(schema.migrationSourceMap).where(eq(schema.migrationSourceMap.organizationId, orgId))
      ).map((row) => row.sourceId);
      expect(ids).toContain('45');
      expect(ids).not.toContain('44');
    });

    it('gives two courses importing the same slug at once different slugs', async () => {
      const slug = `same-${runId}`;
      const [first, second] = await db
        .insert(schema.course)
        .values([
          { title: 'A', description: `migration-queries-${runId}` },
          { title: 'B', description: `migration-queries-${runId}` }
        ])
        .returning({ id: schema.course.id });
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));

      const firstTx = db.transaction(async (tx) => {
        const set = await setImportedCourseSlug(first!.id, slug, tx);
        await held;
        return set;
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      const secondTx = db.transaction((tx) => setImportedCourseSlug(second!.id, slug, tx));
      await new Promise((resolve) => setTimeout(resolve, 200));
      release();

      expect(await Promise.all([firstTx, secondTx])).toEqual([slug, `${slug}-2`]);
    });

    it('keeps the same source id in another organization separate', async () => {
      await upsertMigrationSourceMap(otherOrgId, mapEntry({ runId: otherRun.id, targetId: randomUUID() }));

      const [own] = await getMigrationSourceMaps(orgId, { sourceSystem, sourceKind: 'course', sourceIds: ['42'] });
      expect(own?.targetId).toBe(targetId);
    });
  });
});

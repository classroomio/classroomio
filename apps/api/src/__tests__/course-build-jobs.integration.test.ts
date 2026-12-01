import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const runIntegration = Boolean(process.env.DATABASE_URL);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!runIntegration)('course build jobs against the database', () => {
  let organizationId = '';
  let profileId = '';
  let db: typeof import('@cio/db/drizzle').db;
  let schema: typeof import('@cio/db/schema');
  let queries: typeof import('@cio/db/queries/course-build');
  let eq: typeof import('drizzle-orm').eq;

  const scope = { websiteUrl: 'https://acme.com/', locale: 'en' };

  async function job(values: Record<string, unknown> = {}) {
    return queries.createCourseBuildJob({ organizationId, profileId, scope, ...values } as never);
  }

  async function course(jobId: string, status: string, updatedAt?: string) {
    const [row] = await queries.createCourseBuildCourses([
      { jobId, position: 0, title: 'Course', plan: {}, status, ...(updatedAt ? { updatedAt } : {}) } as never
    ]);

    return row;
  }

  async function courseRow(id: string) {
    return queries.getCourseBuildCourseById(id);
  }

  beforeAll(async () => {
    ({ db } = await import('@cio/db/drizzle'));
    schema = await import('@cio/db/schema');
    queries = await import('@cio/db/queries/course-build');
    ({ eq } = await import('drizzle-orm'));

    profileId = randomUUID();
    const email = `course-build-${profileId}@example.test`;
    await db.insert(schema.user).values({ id: profileId, name: 'Builder', email, emailVerified: true });
    await db
      .insert(schema.profile)
      .values({ id: profileId, fullname: 'Builder', username: `b${profileId.slice(0, 8)}`, email });
    const [organization] = await db
      .insert(schema.organization)
      .values({ name: `course-build-${profileId.slice(0, 8)}` })
      .returning();
    organizationId = organization.id;
  }, 60_000);

  afterAll(async () => {
    if (!organizationId) return;

    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    await db.delete(schema.profile).where(eq(schema.profile.id, profileId));
    await db.delete(schema.user).where(eq(schema.user.id, profileId));
  });

  it('cancels a build and fails its unfinished courses and sources, keeping the ready ones', async () => {
    const build = await job({ status: 'RUNNING' });
    const writing = await course(build.id, 'WRITING');
    const ready = await course(build.id, 'READY');
    const [source] = await queries.createCourseBuildSources([
      { jobId: build.id, position: 0, kind: 'help-center', url: 'https://help.acme.com/', source: {} }
    ]);

    await queries.cancelCourseBuildJob(build.id);

    expect(await queries.getCourseBuildJobById(build.id)).toMatchObject({ status: 'CANCELED' });
    expect(await courseRow(writing.id)).toMatchObject({ status: 'FAILED', error: { code: 'CANCELED' } });
    expect(await courseRow(ready.id)).toMatchObject({ status: 'READY' });
    expect(await queries.getCourseBuildSourceById(source.id)).toMatchObject({ status: 'FAILED' });
  });

  it('reaps stale pending and running builds with their courses, and leaves a build that is still moving', async () => {
    const longAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    const lost = await job({ status: 'PENDING', updatedAt: longAgo });
    const stalled = await job({ status: 'RUNNING', updatedAt: longAgo });
    const stalledCourse = await course(stalled.id, 'PLANNED', longAgo);
    const moving = await job({ status: 'RUNNING', updatedAt: longAgo });
    await course(moving.id, 'WRITING');

    const reaped = await queries.reapStalledCourseBuildJobs(new Date(Date.now() - 20 * 60_000).toISOString());

    const reapedIds = reaped.map((row) => row.id);
    expect(reapedIds).toEqual(expect.arrayContaining([lost.id, stalled.id]));
    expect(reapedIds).not.toContain(moving.id);
    expect(await queries.getCourseBuildJobById(lost.id)).toMatchObject({
      status: 'FAILED',
      error: { code: 'STALLED' }
    });
    expect(await courseRow(stalledCourse.id)).toMatchObject({ status: 'FAILED', error: { code: 'STALLED' } });
    expect(await queries.getCourseBuildJobById(moving.id)).toMatchObject({ status: 'RUNNING' });
    await queries.cancelCourseBuildJob(moving.id);
  });

  it('leaves a stale build alone while one of its stages waits in a queue', async () => {
    const longAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    const queued = await job({ status: 'RUNNING', updatedAt: longAgo });

    const reaped = await queries.reapStalledCourseBuildJobs(new Date(Date.now() - 20 * 60_000).toISOString(), [
      queued.id
    ]);

    expect(reaped.map((row) => row.id)).not.toContain(queued.id);
    await queries.touchCourseBuildJob(queued.id);
    expect(Date.parse((await queries.getCourseBuildJobById(queued.id))!.updatedAt)).toBeGreaterThan(
      Date.parse(longAgo)
    );
    await queries.cancelCourseBuildJob(queued.id);
  });

  it('reserves budget atomically across holders, so concurrent requests cannot all pass alone', async () => {
    const build = await job({ status: 'RUNNING' });

    expect(await queries.reserveCourseBuildBudget(build.id, 'course:a', 0.6, 1)).toBe('reserved');
    expect(await queries.reserveCourseBuildBudget(build.id, 'course:b', 0.6, 1)).toBe('wait');
    const verdicts = await Promise.all(
      Array.from({ length: 5 }, () => queries.reserveCourseBuildBudget(build.id, 'course:b', 0.3, 1))
    );

    expect(verdicts.filter((verdict) => verdict === 'reserved')).toHaveLength(1);
    expect(await queries.getCourseBuildJobById(build.id)).toMatchObject({
      reservedUsd: 0.9,
      reservedUsdByHolder: { 'course:a': 0.6, 'course:b': 0.3 }
    });
    await queries.cancelCourseBuildJob(build.id);
  });

  it('settles a request by freeing its reservation and adding its cost in one step, until the budget is spent', async () => {
    const build = await job({ status: 'RUNNING' });
    await queries.reserveCourseBuildBudget(build.id, 'course:a', 0.6, 1);
    await queries.reserveCourseBuildBudget(build.id, 'course:b', 0.3, 1);

    await queries.settleCourseBuildBudget(build.id, 'course:a', 0.6, 0.25);
    expect(await queries.getCourseBuildJobById(build.id)).toMatchObject({
      costUsd: 0.25,
      reservedUsd: 0.3,
      reservedUsdByHolder: { 'course:b': 0.3 }
    });

    await queries.settleCourseBuildBudget(build.id, 'course:b', 0.3, 0.8);
    expect(await queries.reserveCourseBuildBudget(build.id, 'course:a', 0.01, 1)).toBe('spent');
    expect(await queries.getCourseBuildJobById(build.id)).toMatchObject({ reservedUsd: 0, reservedUsdByHolder: {} });
    await queries.cancelCourseBuildJob(build.id);
  });

  it('frees only what a restarted holder left behind, and a late settle never frees more than its holder holds', async () => {
    const build = await job({ status: 'RUNNING' });
    await queries.reserveCourseBuildBudget(build.id, 'course:a', 0.4, 1);
    await queries.reserveCourseBuildBudget(build.id, 'source:s', 0.2, 1);

    await queries.releaseCourseBuildReservations(build.id, 'course:a');
    await queries.settleCourseBuildBudget(build.id, 'course:a', 0.4, 0.1);

    expect(await queries.getCourseBuildJobById(build.id)).toMatchObject({
      costUsd: 0.1,
      reservedUsd: 0.2,
      reservedUsdByHolder: { 'source:s': 0.2 }
    });
    await queries.cancelCourseBuildJob(build.id);
    expect(await queries.getCourseBuildJobById(build.id)).toMatchObject({ reservedUsd: 0, reservedUsdByHolder: {} });
  });

  it('makes a cancel wait for an in-flight stage write, after which the stage can write nothing', async () => {
    const build = await job({ status: 'RUNNING' });
    const row = await course(build.id, 'WRITING');

    const write = queries.withRunningCourseBuildJob(build.id, async (tx) => {
      await queries.updateCourseBuildCourse(row.id, { status: 'CHECKING' }, tx);
      await sleep(300);

      return true;
    });
    await sleep(50);
    const cancel = queries.cancelCourseBuildJob(build.id);

    await expect(write).resolves.toBe(true);
    await expect(cancel).resolves.toMatchObject({ status: 'CANCELED' });
    expect(await courseRow(row.id)).toMatchObject({ status: 'FAILED', error: { code: 'CANCELED' } });

    const late = await queries.withRunningCourseBuildJob(build.id, async (tx) =>
      queries.updateCourseBuildCourse(row.id, { status: 'READY' }, tx)
    );
    expect(late).toBeNull();
    expect(await courseRow(row.id)).toMatchObject({ status: 'FAILED' });
  });

  it('serializes build starts of one organization, so only one of two concurrent starts records a build', async () => {
    const start = () =>
      queries.withCourseBuildStartLock(organizationId, async (tx) => {
        if (await queries.hasActiveCourseBuildJob(organizationId, tx)) throw new Error('running');

        await sleep(100);

        return queries.createCourseBuildJob({ organizationId, profileId, scope } as never, tx);
      });

    const results = await Promise.allSettled([start(), start()]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    const since = new Date(Date.now() - 60_000).toISOString();
    expect(await queries.countCourseBuildJobsSince(organizationId, since)).toBeGreaterThanOrEqual(1);
  });

  it('lets one export claim the page theme, takes over a stale claim, and finds a theme only for the same contract and brand', async () => {
    const build = await job({ status: 'RUNNING' });
    const now = new Date().toISOString();
    const later = new Date(Date.now() + 60_000).toISOString();

    const claims = await Promise.all([
      queries.claimCourseBuildPageTheme(build.id, now),
      queries.claimCourseBuildPageTheme(build.id, now)
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await queries.claimCourseBuildPageTheme(build.id, later)).toBe(true);

    const theme = { contractVersion: 4, tokensHash: 'abc12345', css: '', heights: {}, model: 'm', attempts: 1 };
    await queries.setCourseBuildPageTheme(build.id, { state: 'ready', theme });
    expect(await queries.claimCourseBuildPageTheme(build.id, later)).toBe(false);

    expect(await queries.findOrganizationPageTheme(organizationId, 4, 'abc12345')).toEqual({
      jobId: build.id,
      pageTheme: { state: 'ready', theme }
    });
    expect(await queries.findOrganizationPageTheme(organizationId, 3, 'abc12345')).toBeNull();
    expect(await queries.findOrganizationPageTheme(organizationId, 4, 'other')).toBeNull();
  });

  it("adds each stage's spend under <stage>:<role>, with the requests a refusal fallback served", async () => {
    const build = await job({ status: 'RUNNING' });
    const usage = { requests: 2, inputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 5 };

    await queries.addCourseBuildJobCost(build.id, 'theme', {
      byRole: { pageTheme: 0.01 },
      seconds: 30,
      usageByRole: { pageTheme: { ...usage, fallbackRequests: 1 } }
    });
    await queries.addCourseBuildJobCost(build.id, 'theme', {
      byRole: { pageTheme: 0.005 },
      seconds: 10,
      usageByRole: { pageTheme: usage }
    });
    await queries.addCourseBuildJobCost(build.id, 'read:1', { byRole: { captions: 0.002 }, seconds: 0 });

    const stored = await queries.getCourseBuildJobById(build.id);
    expect(stored?.costByRole).toEqual({ 'theme:pageTheme': 0.015, 'read:1:captions': 0.002 });
    expect(stored?.usageByRole).toEqual({
      'theme:pageTheme': { ...usage, requests: 4, inputTokens: 20, outputTokens: 10, fallbackRequests: 1 }
    });
    expect(stored?.secondsByStage).toEqual({ theme: 40, 'read:1': 0 });
  });

  it("names the language most of a build's pages are in", async () => {
    const build = await job({ status: 'RUNNING' });
    const [source] = await queries.createCourseBuildSources([
      { jobId: build.id, position: 0, kind: 'product-site', url: 'https://acme.com/', source: {} }
    ]);
    const pages = ['fr', 'fr', 'en', null].map((locale, position) => ({
      jobId: build.id,
      sourceId: source.id,
      url: `https://acme.com/${position}`,
      position,
      page: { locale }
    }));
    await queries.replaceCourseBuildSourcePages(source.id, pages);

    expect(await queries.getCourseBuildMainPageLocale(build.id)).toBe('fr');
    await queries.cancelCourseBuildJob(build.id);
  });
});

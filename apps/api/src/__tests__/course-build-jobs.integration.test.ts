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

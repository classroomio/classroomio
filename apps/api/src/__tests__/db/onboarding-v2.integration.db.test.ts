import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const runIntegration = Boolean(process.env.TEST_DATABASE_URL);

const publishControl = vi.hoisted(() => ({ failuresLeft: 0 }));

vi.mock('@api/services/course-import/course-import', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/course-import/course-import')>();

  return {
    ...original,
    publishCourseImportDraftToExistingCourseService: async (
      ...args: Parameters<typeof original.publishCourseImportDraftToExistingCourseService>
    ) => {
      if (publishControl.failuresLeft > 0) {
        publishControl.failuresLeft -= 1;
        throw new Error('Simulated publish failure');
      }

      return original.publishCourseImportDraftToExistingCourseService(...args);
    }
  };
});

const brandControl = vi.hoisted(() => ({ brands: new Map<string, Promise<Record<string, unknown>>>() }));

vi.mock('@cio/core/services/onboarding/index', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/core/services/onboarding/index')>();

  return {
    ...original,
    extractWebsiteBrand: async (websiteUrl: string) => brandControl.brands.get(websiteUrl) ?? {}
  };
});

describe.skipIf(!runIntegration)('onboarding v2 flow', () => {
  const ownerIds: string[] = [];
  let services: typeof import('@api/services/onboarding');
  let db: typeof import('@cio/db/drizzle').db;
  let schema: typeof import('@cio/db/schema');

  beforeAll(async () => {
    services = await import('@api/services/onboarding');
    ({ db } = await import('@cio/db/drizzle'));
    schema = await import('@cio/db/schema');
  }, 60_000);

  afterAll(async () => {
    const { eq, inArray } = await import('drizzle-orm');
    if (!ownerIds.length) return;

    const sessions = await db
      .select({ organizationId: schema.onboardingSession.organizationId })
      .from(schema.onboardingSession)
      .where(inArray(schema.onboardingSession.profileId, ownerIds));
    const orgIds = [
      ...new Set(sessions.map((session) => session.organizationId).filter((id): id is string => typeof id === 'string'))
    ];
    const groups = orgIds.length
      ? await db.select({ id: schema.group.id }).from(schema.group).where(inArray(schema.group.organizationId, orgIds))
      : [];
    const groupIds = groups.map((group) => group.id);

    await db.delete(schema.onboardingSession).where(inArray(schema.onboardingSession.profileId, ownerIds));
    if (orgIds.length) {
      await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
      await db.delete(schema.courseImportDraft).where(inArray(schema.courseImportDraft.organizationId, orgIds));
      await db.delete(schema.onboardingStarterJob).where(inArray(schema.onboardingStarterJob.organizationId, orgIds));
    }
    if (groupIds.length) {
      const courses = await db
        .select({ id: schema.course.id })
        .from(schema.course)
        .where(inArray(schema.course.groupId, groupIds));
      const courseIds = courses.map((course) => course.id);
      if (courseIds.length) {
        await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
        const feeds = await db
          .select({ id: schema.courseNewsfeed.id })
          .from(schema.courseNewsfeed)
          .where(inArray(schema.courseNewsfeed.courseId, courseIds));
        const feedIds = feeds.map((feed) => feed.id);
        if (feedIds.length) {
          await db
            .delete(schema.courseNewsfeedComment)
            .where(inArray(schema.courseNewsfeedComment.courseNewsfeedId, feedIds));
        }
        await db.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, courseIds));
        await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
      }
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (orgIds.length) {
      await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, orgIds));
      await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    }
    await db.delete(schema.profile).where(inArray(schema.profile.id, ownerIds));
    await db.delete(schema.user).where(inArray(schema.user.id, ownerIds));
  }, 60_000);

  const business = {
    firstOutcome: 'onboard-customers',
    contextMode: 'none',
    jobRole: 'founder',
    companySize: 'solo',
    learningMethod: 'self-serve'
  } as never;

  async function createOwner(name: string): Promise<string> {
    const ownerId = randomUUID();
    const email = `onboarding-${ownerId}@example.test`;
    await db.insert(schema.user).values({ id: ownerId, name, email, emailVerified: true });
    ownerIds.push(ownerId);
    await db.insert(schema.profile).values({
      id: ownerId,
      fullname: name,
      username: `u${ownerId.slice(0, 8)}`,
      email,
      isEmailVerified: true
    });

    return ownerId;
  }

  async function createOwnerAtWorkspace(name: string): Promise<string> {
    const ownerId = await createOwner(name);
    await services.startOnboarding(ownerId, { termsAccepted: true });
    await services.submitBusiness(ownerId, business);

    return ownerId;
  }

  it('rejects steps out of order', async () => {
    const profileId = await createOwner('Test Owner');

    await expect(services.submitBusiness(profileId, business)).rejects.toMatchObject({ statusCode: 404 });

    await services.startOnboarding(profileId, { termsAccepted: true });

    await expect(
      services.submitWorkspace(profileId, {
        fullname: 'Test Owner',
        orgName: 'Acme',
        siteName: `acme-${profileId.slice(0, 6)}`
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('walks business, workspace, customise and complete', async () => {
    const profileId = await createOwner('Test Owner');
    await services.startOnboarding(profileId, { termsAccepted: true });

    const afterBusiness = await services.submitBusiness(profileId, business);
    expect(afterBusiness.phase).toBe('workspace');

    const siteName = `acme-${profileId.slice(0, 6)}`;
    const afterWorkspace = await services.submitWorkspace(profileId, {
      fullname: 'Test Owner',
      orgName: 'Acme',
      siteName
    });
    expect(afterWorkspace.phase).toBe('customise');
    expect(afterWorkspace.organization?.siteName).toBe(siteName);
    expect((await services.checkOnboardingSiteName(profileId, siteName)).available).toBe(true);

    const again = await services.submitWorkspace(profileId, {
      fullname: 'Test Owner',
      orgName: 'Acme Co',
      siteName
    });
    expect(again.organization?.id).toBe(afterWorkspace.organization?.id);
    expect(again.organization?.name).toBe('Acme Co');

    const status = await services.getStarterStatus(profileId);
    expect(status.drafts).toHaveLength(4);

    await expect(
      services.applyCustomisation(profileId, { orgName: 'Acme Co', brandColour: 'blue', landingTheme: 'bold' as never })
    ).rejects.toMatchObject({ statusCode: 403, code: 'UPGRADE_REQUIRED' });
    expect((await services.getOnboardingState(profileId)).phase).toBe('customise');

    const applied = await services.applyCustomisation(profileId, {
      orgName: 'Acme Co',
      brandColour: 'blue',
      landingTheme: 'quartz'
    });
    expect(applied.phase).toBe('customise');
    expect(applied.starterCourseIds).toHaveLength(4);

    const reapplied = await services.applyCustomisation(profileId, {
      orgName: 'Acme Co',
      brandColour: 'blue',
      landingTheme: 'quartz'
    });
    expect([...reapplied.starterCourseIds].sort()).toEqual([...applied.starterCourseIds].sort());

    const done = await services.completeOnboarding(profileId, { via: 'skip_to_academy' } as never);
    expect(done.phase).toBe('complete');
    expect(done.tour.status).toBe('dismissed');

    const repeat = await services.completeOnboarding(profileId, { via: 'skip_to_academy' } as never);
    expect(repeat.phase).toBe('complete');
  });

  it('discards a half-created course and creates it again on retry', async () => {
    const { and, like, ne } = await import('drizzle-orm');
    const ownerId = await createOwnerAtWorkspace('Rollback Owner');
    const workspace = await services.submitWorkspace(ownerId, {
      fullname: 'Rollback Owner',
      orgName: 'Rollback Co',
      siteName: `rb-${ownerId.slice(0, 6)}`
    });
    const organizationId = workspace.organization!.id;
    const liveStarterCourses = () =>
      db
        .select({ id: schema.course.id, title: schema.course.title })
        .from(schema.course)
        .where(and(like(schema.course.seedKey, `onboarding:${organizationId}:%`), ne(schema.course.status, 'DELETED')));

    publishControl.failuresLeft = 1;
    await expect(
      services.applyCustomisation(ownerId, { orgName: 'Renamed Co', brandColour: 'blue', landingTheme: 'quartz' })
    ).rejects.toMatchObject({ code: 'ONBOARDING_STARTER_APPLY_FAILED' });

    expect(await liveStarterCourses()).toHaveLength(0);
    expect((await services.getOnboardingState(ownerId)).phase).toBe('customise');

    const applied = await services.applyCustomisation(ownerId, {
      orgName: 'Renamed Co',
      brandColour: 'blue',
      landingTheme: 'quartz'
    });
    const courses = await liveStarterCourses();

    expect(applied.phase).toBe('customise');
    expect(courses).toHaveLength(4);
    expect([...applied.starterCourseIds].sort()).toEqual(courses.map((course) => course.id).sort());
    expect(courses.some((course) => course.title.includes('Renamed Co'))).toBe(true);
    expect(courses.some((course) => course.title.includes('Rollback Co'))).toBe(false);
  });

  async function createOwnerWithStarterDrafts(name: string, siteName: string) {
    const ownerId = await createOwnerAtWorkspace(name);
    const workspace = await services.submitWorkspace(ownerId, { fullname: name, orgName: `${name} Co`, siteName });

    return { ownerId, organizationId: workspace.organization!.id };
  }

  async function starterDraftRows(organizationId: string) {
    const { listStarterDrafts, getLatestStarterJob } = await import('@cio/db/queries');
    const job = await getLatestStarterJob(organizationId);

    return listStarterDrafts(organizationId, job!.id);
  }

  it('links a course an earlier apply created but could not link, instead of creating another', async () => {
    const { eq } = await import('drizzle-orm');
    const { ownerId, organizationId } = await createOwnerWithStarterDrafts(
      'Link Owner',
      `ln-${randomUUID().slice(0, 6)}`
    );
    const customise = { orgName: 'Link Co', brandColour: 'blue', landingTheme: 'quartz' } as never;
    const applied = await services.applyCustomisation(ownerId, customise);
    const [unlinked] = await starterDraftRows(organizationId);
    await db
      .update(schema.courseImportDraft)
      .set({ status: 'DRAFT', publishedCourseId: null })
      .where(eq(schema.courseImportDraft.id, unlinked.id));

    const reapplied = await services.applyCustomisation(ownerId, customise);

    expect([...reapplied.starterCourseIds].sort()).toEqual([...applied.starterCourseIds].sort());
    const relinked = (await starterDraftRows(organizationId)).find((draft) => draft.id === unlinked.id);
    expect(relinked).toMatchObject({ status: 'PUBLISHED', publishedCourseId: unlinked.publishedCourseId });
  });

  it('creates one set of starter courses when customise is applied twice at once', async () => {
    const { ownerId, organizationId } = await createOwnerWithStarterDrafts(
      'Twice Owner',
      `tw-${randomUUID().slice(0, 6)}`
    );
    const customise = { orgName: 'Twice Co', brandColour: 'blue', landingTheme: 'quartz' } as never;

    const [first, second] = await Promise.all([
      services.applyCustomisation(ownerId, customise),
      services.applyCustomisation(ownerId, customise)
    ]);

    expect([...second.starterCourseIds].sort()).toEqual([...first.starterCourseIds].sort());
    expect(new Set(first.starterCourseIds).size).toBe(4);
    const drafts = await starterDraftRows(organizationId);
    expect(drafts.every((draft) => draft.status === 'PUBLISHED' && draft.publishedCourseId)).toBe(true);
    expect(new Set(drafts.map((draft) => draft.publishedCourseId))).toEqual(new Set(first.starterCourseIds));
  });

  it('keeps every tour step when two tour updates arrive at once', async () => {
    const { ownerId } = await createOwnerWithStarterDrafts('Tour Owner', `to-${randomUUID().slice(0, 6)}`);
    await services.applyCustomisation(ownerId, {
      orgName: 'Tour Co',
      brandColour: 'blue',
      landingTheme: 'quartz'
    } as never);
    await services.completeOnboarding(ownerId, { via: 'publish' } as never);
    const { ONBOARDING_TOUR_STEP_IDS } = await import('@cio/utils/constants/onboarding');
    const [firstStep, secondStep] = ONBOARDING_TOUR_STEP_IDS;

    await Promise.all([
      services.updateOnboardingTour(ownerId, { completedStepId: firstStep }),
      services.updateOnboardingTour(ownerId, { status: 'active', completedStepId: secondStep })
    ]);

    const concurrent = await services.getOnboardingState(ownerId);
    expect([...concurrent.tour.completedStepIds].sort()).toEqual([firstStep, secondStep].sort());

    await services.updateOnboardingTour(ownerId, { completedStepId: firstStep });

    const { tour } = await services.getOnboardingState(ownerId);
    expect(tour.status).toBe('active');
    expect([...tour.completedStepIds].sort()).toEqual([firstStep, secondStep].sort());
  });

  it('stores the brand of the website the person submitted, and drops one read for a website they since changed', async () => {
    const profileId = await createOwner('Brand Owner');
    await services.startOnboarding(profileId, { termsAccepted: true });
    const website = { ...(business as object), contextMode: 'website' } as never;
    let releaseOldBrand: (brand: Record<string, unknown>) => void = () => undefined;
    brandControl.brands.set(
      'https://old.example.test/',
      new Promise((resolve) => {
        releaseOldBrand = resolve;
      })
    );
    brandControl.brands.set('https://new.example.test/', Promise.resolve({ productName: 'New Brand' }));

    await services.submitBusiness(profileId, {
      ...(website as object),
      websiteUrl: 'https://old.example.test/'
    } as never);
    await services.saveBusinessDraft(profileId, { websiteUrl: 'https://new.example.test/' });
    await services.submitBusiness(profileId, {
      ...(website as object),
      websiteUrl: 'https://new.example.test/'
    } as never);

    await vi.waitFor(async () => {
      expect((await services.getOnboardingState(profileId)).brand.productName).toBe('New Brand');
    });
    releaseOldBrand({ productName: 'Old Brand' });
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect((await services.getOnboardingState(profileId)).brand.productName).toBe('New Brand');
  });

  it('writes no brand read for a website once the person left onboarding while it was in flight', async () => {
    const { eq } = await import('drizzle-orm');
    const profileId = await createOwner('Ended Brand Owner');
    await services.startOnboarding(profileId, { termsAccepted: true });
    let releaseBrand: (brand: Record<string, unknown>) => void = () => undefined;
    brandControl.brands.set(
      'https://ended.example.test/',
      new Promise((resolve) => {
        releaseBrand = resolve;
      })
    );
    const website = { ...(business as object), contextMode: 'website' } as never;

    await services.submitBusiness(profileId, {
      ...(website as object),
      websiteUrl: 'https://ended.example.test/'
    } as never);
    const completedAt = new Date().toISOString();
    await db
      .update(schema.onboardingSession)
      .set({ phase: 'complete', completedAt })
      .where(eq(schema.onboardingSession.profileId, profileId));

    releaseBrand({ productName: 'Late Brand' });
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect((await services.getOnboardingState(profileId)).brand.productName ?? null).toBeNull();
  });

  it('closes a starter job left running past the stale window, keeping its drafts', async () => {
    const { eq } = await import('drizzle-orm');
    const { getStarterJobById, reapStalledStarterJobs } = await import('@cio/db/queries');
    const { organizationId } = await createOwnerWithStarterDrafts('Stale Owner', `st-${randomUUID().slice(0, 6)}`);
    const [job] = await db
      .select()
      .from(schema.onboardingStarterJob)
      .where(eq(schema.onboardingStarterJob.organizationId, organizationId));
    const longAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    await db
      .update(schema.onboardingStarterJob)
      .set({ status: 'RUNNING', stage: 'drafting', finishedAt: null, updatedAt: longAgo })
      .where(eq(schema.onboardingStarterJob.id, job.id));

    const reaped = await reapStalledStarterJobs(new Date(Date.now() - 20 * 60_000).toISOString());

    expect(reaped).toContain(job.id);
    expect(await getStarterJobById(job.id)).toMatchObject({
      status: 'FAILED',
      stage: 'done',
      error: { code: 'STALLED' }
    });
    expect(await starterDraftRows(organizationId)).toHaveLength(4);
  });

  it('keeps a single organisation when the workspace step is submitted twice at once', async () => {
    const ownerId = await createOwnerAtWorkspace('Race Owner');

    const siteName = `race-${ownerId.slice(0, 6)}`;
    const payload = { fullname: 'Race Owner', orgName: 'Race Co', siteName };
    const results = await Promise.allSettled([
      services.submitWorkspace(ownerId, payload),
      services.submitWorkspace(ownerId, payload)
    ]);

    const { eq } = await import('drizzle-orm');
    const organizations = await db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.siteName, siteName));

    expect(organizations).toHaveLength(1);
    expect(results.some((result) => result.status === 'fulfilled')).toBe(true);

    for (const result of results) {
      if (result.status === 'rejected') {
        expect(result.reason).toMatchObject({ statusCode: 409, code: 'SITENAME_EXISTS' });
      }
    }

    const state = await services.getOnboardingState(ownerId);
    expect(state.organization?.id).toBe(organizations[0].id);
    expect(state.phase).toBe('customise');
  });

  it('records onboarding spend without taking it from the allowance or credits', async () => {
    const { eq, and } = await import('drizzle-orm');
    const { getMonthlyTokenUsage, insertTokenUsageAndDrainCredits } = await import('@cio/db/queries/agent');
    const profileId = await createOwnerAtWorkspace('Spend Owner');
    const workspace = await services.submitWorkspace(profileId, {
      fullname: 'Spend Owner',
      orgName: 'Spend Co',
      siteName: `spend-${profileId.slice(0, 6)}`
    });
    const orgId = workspace.organization!.id;
    const since = new Date(Date.now() - 60_000);
    const before = await getMonthlyTokenUsage(orgId, since);

    await insertTokenUsageAndDrainCredits({
      orgId,
      userId: profileId,
      courseId: '00000000-0000-0000-0000-000000000000',
      promptTokens: 4_000,
      completionTokens: 1_000,
      costUnits: 5_000,
      model: 'gemini-3.1-flash-lite',
      planAllowance: 0,
      since,
      countsTowardBalance: false
    });

    const rows = await db
      .select({ countsTowardBalance: schema.aiTokenUsage.countsTowardBalance })
      .from(schema.aiTokenUsage)
      .where(and(eq(schema.aiTokenUsage.orgId, orgId), eq(schema.aiTokenUsage.costUnits, 5_000)));

    expect(rows).toEqual([{ countsTowardBalance: false }]);
    expect(await getMonthlyTokenUsage(orgId, since)).toBe(before);
  });
});

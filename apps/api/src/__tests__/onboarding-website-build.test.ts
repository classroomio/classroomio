import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  courseBuildAvailable: true,
  startCourseBuild: vi.fn(),
  runStarterJob: vi.fn(),
  updateStarterJob: vi.fn(),
  createStarterJob: vi.fn(async (values: Record<string, unknown>) => ({
    id: 'starter-1',
    status: 'PENDING',
    ...values
  }))
}));

vi.mock('@cio/core/services/course-builder/build', () => ({
  startCourseBuild: mocks.startCourseBuild,
  cancelCourseBuild: vi.fn(),
  getCourseBuildSummary: vi.fn()
}));

vi.mock('@cio/core/services/onboarding/index', () => ({
  isCourseBuildAvailable: () => mocks.courseBuildAvailable,
  isOnboardingAiAvailable: () => true,
  runStarterJob: mocks.runStarterJob,
  fillMissingStarterSlots: vi.fn()
}));

vi.mock('@cio/jobs', () => ({
  isRedisConfigured: () => true,
  enqueueOnboardingStarterJob: vi.fn()
}));

vi.mock('@cio/db/queries', () => ({
  createStarterJob: mocks.createStarterJob,
  updateStarterJob: mocks.updateStarterJob,
  getOnboardingSession: vi.fn(async () => ({
    business: {
      contextMode: 'website',
      websiteUrl: 'acme.com',
      firstOutcome: 'onboard-customers',
      jobRole: 'founder',
      companySize: '11-50',
      learningMethod: 'self-serve'
    },
    brand: { productName: 'Acme' }
  })),
  getOrganizationById: vi.fn(async () => ({ id: 'org-1', name: 'Acme' })),
  archiveUnpublishedStarterDrafts: vi.fn(),
  cancelActiveStarterJobs: vi.fn(),
  countStarterJobs: vi.fn(),
  discardStarterCourse: vi.fn(),
  getCourseBySeedKey: vi.fn(),
  getLatestStarterJob: vi.fn(),
  listStarterDrafts: vi.fn(),
  markStarterDraftPublished: vi.fn(),
  renameStarterDraft: vi.fn(),
  replaceStarterDraftContent: vi.fn(),
  setStarterDraftArchived: vi.fn()
}));

vi.mock('@cio/db/queries/auth', () => ({ getProfileById: vi.fn(async () => ({ id: 'profile-1', locale: 'en' })) }));

import { deriveScreen } from '@api/services/onboarding/session';
import { startStarterJob } from '@api/services/onboarding/starter';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.courseBuildAvailable = true;
  mocks.startCourseBuild.mockResolvedValue({ id: 'build-1' });
});

describe('onboarding website builds', () => {
  it('hands a website answer to a course build and marks the starter job done, since the build reports its own progress', async () => {
    const job = await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(job.mode).toBe('website');
    expect(mocks.startCourseBuild).toHaveBeenCalledWith({
      organizationId: 'org-1',
      profileId: 'profile-1',
      scope: {
        websiteUrl: 'https://acme.com/',
        locale: 'en',
        answers: {
          firstOutcome: 'onboard-customers',
          jobRole: 'founder',
          companySize: '11-50',
          learningMethod: 'self-serve'
        }
      }
    });
    expect(mocks.updateStarterJob).toHaveBeenCalledWith(
      'starter-1',
      expect.objectContaining({ courseBuildJobId: 'build-1', status: 'COMPLETED', stage: 'done' })
    );
    expect(mocks.runStarterJob).not.toHaveBeenCalled();
  });

  it('marks the starter job failed when the build cannot be queued', async () => {
    mocks.startCourseBuild.mockRejectedValue(new Error('redis down'));

    await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(mocks.updateStarterJob).toHaveBeenCalledWith(
      'starter-1',
      expect.objectContaining({
        status: 'FAILED',
        error: expect.objectContaining({ code: 'COURSE_BUILD_NOT_STARTED' })
      })
    );
  });

  it('keeps starter drafts when website builds are switched off', async () => {
    mocks.courseBuildAvailable = false;

    const job = await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(job.mode).toBe('ai');
    expect(mocks.startCourseBuild).not.toHaveBeenCalled();
  });
});

describe('deriveScreen with a website build', () => {
  const doneJob = { status: 'COMPLETED', createdAt: '2026-11-26T10:00:00.000Z' } as never;
  const build = (status: string, stage: string, createdAt = new Date().toISOString()) => ({ status, stage, createdAt });

  it('keeps the person on preparing while the build reads the site and plans its courses', () => {
    for (const stage of ['queued', 'discover', 'read', 'understand', 'plan']) {
      expect(deriveScreen({ phase: 'customise', job: doneJob, build: build('RUNNING', stage) })).toBe('preparing');
    }
  });

  it('plays the short preparing sequence for a sample starter, then moves on', () => {
    const justNow = new Date().toISOString();
    const earlier = new Date(Date.now() - 60_000).toISOString();

    expect(
      deriveScreen({ phase: 'customise', job: { mode: 'sample', status: 'COMPLETED', createdAt: justNow } as never })
    ).toBe('preparing');
    expect(
      deriveScreen({ phase: 'customise', job: { mode: 'sample', status: 'COMPLETED', createdAt: earlier } as never })
    ).toBe('customise');
  });

  it('moves on to customise once the first course is being written, or the build has ended', () => {
    expect(deriveScreen({ phase: 'customise', job: doneJob, build: build('RUNNING', 'write') })).toBe('customise');
    expect(deriveScreen({ phase: 'customise', job: doneJob, build: build('FAILED', 'done') })).toBe('customise');
    expect(deriveScreen({ phase: 'customise', job: doneJob, build: null })).toBe('customise');
  });

  it('stops holding the preparing screen after ten minutes, even for a build still queued or reading', () => {
    const elevenMinutesAgo = new Date(Date.now() - 11 * 60_000).toISOString();

    expect(
      deriveScreen({ phase: 'customise', job: doneJob, build: build('PENDING', 'queued', elevenMinutesAgo) })
    ).toBe('customise');
    expect(
      deriveScreen({
        phase: 'customise',
        job: doneJob,
        build: { ...build('RUNNING', 'read', elevenMinutesAgo), startedAt: new Date().toISOString() }
      })
    ).toBe('preparing');
  });
});

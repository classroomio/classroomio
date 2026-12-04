import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  courseBuildAvailable: true,
  isAdmin: true,
  startCourseBuild: vi.fn(),
  cancelCourseBuild: vi.fn(),
  cancelCourseBuildJobBeforeCourses: vi.fn(),
  getCourseBuildSummary: vi.fn(),
  runStarterJob: vi.fn(),
  updateStarterJob: vi.fn(),
  recordCourseBuildResult: vi.fn(),
  finishRunningStarterJob: vi.fn(
    async (jobId: string, patch: Record<string, unknown>): Promise<{ id: string } | null> => ({ id: jobId, ...patch })
  ),
  claimPendingStarterJob: vi.fn(async (jobId: string) => ({ id: jobId, status: 'RUNNING' })),
  enqueueOnboardingStarterJob: vi.fn(),
  countCourseBuildJobsSince: vi.fn(async () => 0),
  deleteCourse: vi.fn(),
  listCourseBuildCourses: vi.fn(async (): Promise<Record<string, unknown>[]> => []),
  cancelActiveStarterJobs: vi.fn(async () => 0),
  createStarterJob: vi.fn(async (values: Record<string, unknown>) => ({
    id: 'starter-1',
    status: 'PENDING',
    ...values
  }))
}));

vi.mock('@cio/core/services/course-builder/build', () => ({
  startCourseBuild: mocks.startCourseBuild,
  cancelCourseBuild: mocks.cancelCourseBuild,
  getCourseBuildSummary: mocks.getCourseBuildSummary
}));

vi.mock('@cio/core/services/onboarding/index', () => ({
  isCourseBuildAvailable: () => mocks.courseBuildAvailable,
  isOnboardingAiAvailable: () => true,
  runStarterJob: mocks.runStarterJob,
  fillMissingStarterSlots: vi.fn()
}));

vi.mock('@cio/jobs', () => ({
  isRedisConfigured: () => true,
  enqueueOnboardingStarterJob: mocks.enqueueOnboardingStarterJob
}));

vi.mock('@cio/db/queries', () => ({
  createStarterJob: mocks.createStarterJob,
  updateStarterJob: mocks.updateStarterJob,
  finishRunningStarterJob: mocks.finishRunningStarterJob,
  claimPendingStarterJob: mocks.claimPendingStarterJob,
  getLessonsByCourseId: vi.fn(async () => []),
  listCourseBuildCourses: mocks.listCourseBuildCourses,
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
  getOrganizationByProfileId: vi.fn(async () => []),
  isUserOrgAdmin: vi.fn(async () => mocks.isAdmin),
  archiveUnpublishedStarterDrafts: vi.fn(),
  cancelActiveStarterJobs: mocks.cancelActiveStarterJobs,
  cancelCourseBuildJobBeforeCourses: mocks.cancelCourseBuildJobBeforeCourses,
  countStarterJobs: vi.fn(),
  discardStarterCourse: vi.fn(),
  getCourseBySeedKey: vi.fn(),
  getLatestStarterJob: vi.fn(),
  listStarterDrafts: vi.fn(),
  markStarterDraftPublished: vi.fn(),
  renameStarterDraft: vi.fn(),
  replaceStarterDraftContent: vi.fn(),
  setStarterDraftArchived: vi.fn(),
  withStarterCoursesLock: vi.fn(async (_organizationId: string, work: () => Promise<unknown>) => work())
}));

vi.mock('@cio/db/queries/auth', () => ({
  getProfileById: vi.fn(async () => ({ id: 'profile-1', locale: 'en' })),
  syncProfileEmailVerificationFromAuthUser: vi.fn(async () => ({
    id: 'profile-1',
    email: 'owner@acme.com',
    fullname: 'Owner',
    locale: 'en',
    isEmailVerified: true
  }))
}));

vi.mock('@cio/core/services/course/course', () => ({
  createCourse: vi.fn(),
  deleteCourse: mocks.deleteCourse,
  updateCourse: vi.fn()
}));

vi.mock('@cio/db/queries/course-build', () => ({
  getCourseBuildJobById: vi.fn(async () => null),
  countCourseBuildJobsSince: mocks.countCourseBuildJobsSince
}));

vi.mock('@cio/core/services/course-builder/result', () => ({ recordCourseBuildResult: mocks.recordCourseBuildResult }));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: vi.fn(async (work: (tx: unknown) => unknown) => work({})) } }));

import {
  countStarterJobs,
  getLatestStarterJob,
  getOnboardingSession,
  isUserOrgAdmin,
  listStarterDrafts
} from '@cio/db/queries';
import { syncProfileEmailVerificationFromAuthUser } from '@cio/db/queries/auth';
import { deriveScreen, getOnboardingState, requireOnboardingSession } from '@api/services/onboarding/session';
import { regenerateStarterCourses, renameProductInDraft, startStarterJob } from '@api/services/onboarding/starter';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.courseBuildAvailable = true;
  mocks.isAdmin = true;
  mocks.startCourseBuild.mockResolvedValue({ id: 'build-1' });
  mocks.cancelCourseBuild.mockResolvedValue(undefined);
  mocks.finishRunningStarterJob.mockImplementation(async (jobId: string, patch: Record<string, unknown>) => ({
    id: jobId,
    ...patch
  }));
  mocks.cancelCourseBuildJobBeforeCourses.mockResolvedValue({
    status: 'canceled',
    job: { id: 'build-1', status: 'CANCELED', stage: 'done', endedStage: 'write' }
  });
});

describe('onboarding website builds', () => {
  it('hands a website answer to a course build and marks the starter job done, since the build reports its own progress', async () => {
    const job = await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(job.mode).toBe('website');
    expect(mocks.startCourseBuild).toHaveBeenCalledWith(
      {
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
      },
      { check: expect.any(Function) }
    );
    expect(mocks.updateStarterJob).not.toHaveBeenCalled();
    expect(mocks.finishRunningStarterJob).toHaveBeenCalledWith(
      'starter-1',
      expect.objectContaining({ courseBuildJobId: 'build-1', status: 'COMPLETED', stage: 'done' })
    );
    expect(mocks.runStarterJob).not.toHaveBeenCalled();
  });

  it('marks the starter job failed when the build cannot be queued', async () => {
    mocks.startCourseBuild.mockRejectedValue(new Error('redis down'));

    await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(mocks.finishRunningStarterJob).toHaveBeenCalledWith(
      'starter-1',
      expect.objectContaining({
        status: 'FAILED',
        error: expect.objectContaining({ code: 'COURSE_BUILD_NOT_STARTED' })
      })
    );
  });

  it('counts onboarding starts toward the daily build cap under the build-start lock', async () => {
    const lockedClient = { locked: true };
    mocks.startCourseBuild.mockImplementation(async (_input, options) => {
      await options.check(lockedClient);

      return { id: 'build-1' };
    });
    mocks.countCourseBuildJobsSince.mockResolvedValue(3);

    await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(mocks.countCourseBuildJobsSince).toHaveBeenCalledWith('org-1', expect.any(String), lockedClient);
    expect(mocks.finishRunningStarterJob).toHaveBeenCalledWith(
      'starter-1',
      expect.objectContaining({ courseBuildJobId: 'build-1', status: 'COMPLETED' })
    );
  });

  it('marks the starter job failed instead of starting a build past the daily cap', async () => {
    mocks.startCourseBuild.mockImplementation(async (_input, options) => {
      await options.check({});

      return { id: 'build-1' };
    });
    mocks.countCourseBuildJobsSince.mockResolvedValue(4);

    await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(mocks.finishRunningStarterJob).toHaveBeenCalledTimes(1);
    expect(mocks.finishRunningStarterJob).toHaveBeenCalledWith(
      'starter-1',
      expect.objectContaining({
        status: 'FAILED',
        error: expect.objectContaining({ code: 'COURSE_BUILD_NOT_STARTED' })
      })
    );
  });

  it('refuses to start a job for an unverified email before reading or spending anything', async () => {
    vi.mocked(syncProfileEmailVerificationFromAuthUser).mockResolvedValueOnce({
      id: 'profile-1',
      email: 'owner@acme.com',
      isEmailVerified: false
    } as never);

    await expect(startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' })).rejects.toMatchObject({
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED'
    });
    expect(mocks.createStarterJob).not.toHaveBeenCalled();
    expect(mocks.startCourseBuild).not.toHaveBeenCalled();
  });

  it('keeps starter drafts when website builds are switched off', async () => {
    mocks.courseBuildAvailable = false;

    const job = await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(job.mode).toBe('ai');
    expect(mocks.startCourseBuild).not.toHaveBeenCalled();
    expect(mocks.enqueueOnboardingStarterJob).toHaveBeenCalledWith({ jobId: 'starter-1', organizationId: 'org-1' });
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

describe('requireOnboardingSession', () => {
  const sessionIn = (phase: string, organizationId: string | null) =>
    vi.mocked(getOnboardingSession).mockResolvedValueOnce({ phase, organizationId } as never);

  it('returns the session of a caller who still administers its organization', async () => {
    sessionIn('customise', 'org-1');

    await expect(requireOnboardingSession('profile-1', ['customise'])).resolves.toMatchObject({
      organizationId: 'org-1'
    });
    expect(isUserOrgAdmin).toHaveBeenCalledWith('org-1', 'profile-1');
  });

  it('refuses a caller who was removed or demoted from the organization', async () => {
    sessionIn('customise', 'org-1');
    mocks.isAdmin = false;

    await expect(requireOnboardingSession('profile-1', ['customise'])).rejects.toMatchObject({
      statusCode: 403,
      code: 'ORG_TEAM_NOT_AUTHORIZED'
    });
  });

  it('does not check membership before the workspace exists', async () => {
    sessionIn('business', null);

    await expect(requireOnboardingSession('profile-1', ['business'])).resolves.toMatchObject({ phase: 'business' });
    expect(isUserOrgAdmin).not.toHaveBeenCalled();
  });
});

describe('getOnboardingState for a creator who no longer administers the workspace', () => {
  it('still reports the state, with isEmailVerified false, for an unverified email', async () => {
    vi.mocked(syncProfileEmailVerificationFromAuthUser).mockResolvedValueOnce({
      id: 'profile-1',
      email: 'owner@acme.com',
      fullname: 'Owner',
      isEmailVerified: false
    } as never);
    vi.mocked(getOnboardingSession).mockResolvedValueOnce(null as never);

    await expect(getOnboardingState('profile-1')).resolves.toMatchObject({
      screen: 'business',
      hasSession: false,
      isEmailVerified: false
    });
  });

  it('reports onboarding complete, since every remaining step would refuse them', async () => {
    vi.mocked(getOnboardingSession).mockResolvedValue({
      phase: 'customise',
      organizationId: 'org-1',
      business: {},
      brand: {},
      tour: {}
    } as never);
    vi.mocked(getLatestStarterJob).mockResolvedValue(null);
    mocks.isAdmin = false;

    await expect(getOnboardingState('profile-1')).resolves.toMatchObject({ screen: 'complete', phase: 'customise' });
  });
});

describe('regenerateStarterCourses after a website build', () => {
  const websiteJob = {
    id: 'starter-1',
    mode: 'website',
    status: 'COMPLETED',
    courseBuildJobId: 'build-1',
    input: { contextMode: 'website', websiteUrl: 'https://acme.com/' },
    createdAt: '2026-11-26T10:00:00.000Z'
  };
  const builtCourse = { status: 'READY', courseId: 'course-1' };

  beforeEach(() => {
    vi.mocked(getOnboardingSession).mockResolvedValue({
      phase: 'customise',
      organizationId: 'org-1',
      business: { contextMode: 'website', websiteUrl: 'acme.com', firstOutcome: 'onboard-customers' },
      brand: { productName: 'Acme' }
    } as never);
    vi.mocked(getLatestStarterJob).mockResolvedValue(websiteJob as never);
    vi.mocked(listStarterDrafts).mockResolvedValue([]);
    vi.mocked(countStarterJobs).mockResolvedValue(1);
  });

  it('refuses an unverified email before touching the current job', async () => {
    vi.mocked(syncProfileEmailVerificationFromAuthUser).mockResolvedValueOnce({
      id: 'profile-1',
      email: 'owner@acme.com',
      isEmailVerified: false
    } as never);

    await expect(regenerateStarterCourses('profile-1')).rejects.toMatchObject({
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED'
    });
    expect(mocks.cancelCourseBuild).not.toHaveBeenCalled();
    expect(mocks.createStarterJob).not.toHaveBeenCalled();
  });

  it('refuses once the build has created a course, and leaves the build running', async () => {
    mocks.getCourseBuildSummary.mockResolvedValue({ courses: [builtCourse] });

    await expect(regenerateStarterCourses('profile-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.cancelCourseBuildJobBeforeCourses).not.toHaveBeenCalled();
    expect(mocks.createStarterJob).not.toHaveBeenCalled();
  });

  it('refuses, and creates nothing, when the build creates a course while it is being canceled', async () => {
    mocks.getCourseBuildSummary.mockResolvedValue({ courses: [] });
    mocks.cancelCourseBuildJobBeforeCourses.mockResolvedValue({ status: 'courses-created' });

    await expect(regenerateStarterCourses('profile-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.createStarterJob).not.toHaveBeenCalled();
  });

  it('refuses, and cancels the replacement, when a course the old build left cannot be deleted', async () => {
    mocks.getCourseBuildSummary.mockResolvedValue({ courses: [] });
    mocks.listCourseBuildCourses.mockResolvedValue([{ status: 'WRITING', courseId: 'course-1' }]);
    mocks.deleteCourse.mockRejectedValueOnce(new Error('storage down'));

    await expect(regenerateStarterCourses('profile-1')).rejects.toMatchObject({ statusCode: 409 });

    expect(mocks.deleteCourse).toHaveBeenCalledWith('course-1');
    expect(mocks.cancelActiveStarterJobs).toHaveBeenCalled();
    expect(mocks.startCourseBuild).not.toHaveBeenCalled();
  });

  it('cancels a build that created nothing yet, records its result, and starts a new job', async () => {
    mocks.getCourseBuildSummary.mockResolvedValue({ courses: [{ status: 'WRITING', courseId: null }] });

    await regenerateStarterCourses('profile-1');

    expect(mocks.cancelCourseBuildJobBeforeCourses).toHaveBeenCalledWith('build-1', expect.anything());
    expect(mocks.recordCourseBuildResult).toHaveBeenCalledWith('build-1', 'write');
    expect(mocks.createStarterJob).toHaveBeenCalledOnce();
  });

  it('cancels the build when the starter job loses the handoff, so the replaced job builds nothing', async () => {
    mocks.finishRunningStarterJob.mockResolvedValue(null);

    await startStarterJob({ organizationId: 'org-1', profileId: 'profile-1' });

    expect(mocks.cancelCourseBuild).toHaveBeenCalledWith('build-1');
  });
});

function starterDraft(productName: string, htmlName: string) {
  return {
    title: `Getting started with ${productName}`,
    draft: {
      course: {
        title: `Getting started with ${productName}`,
        description: `Learn ${productName}.`,
        type: 'SELF_PACED'
      },
      sections: [{ externalId: 's1', title: `${productName} basics`, order: 1 }],
      lessons: [{ externalId: 's1l1', sectionExternalId: 's1', title: 'First steps', order: 1 }],
      lessonLanguages: [{ lessonExternalId: 's1l1', locale: 'en', content: `<p>Open ${htmlName} to begin.</p>` }]
    }
  };
}

describe('renameProductInDraft', () => {
  it('renames text fields and keeps payload keys when the old name is a key', () => {
    const renamed = renameProductInDraft(starterDraft('course', 'course'), 'course', 'Acme');
    const draft = renamed?.draft as ReturnType<typeof starterDraft>['draft'];

    expect(renamed?.title).toBe('Getting started with Acme');
    expect(draft.course.title).toBe('Getting started with Acme');
    expect(draft.sections[0].title).toBe('Acme basics');
    expect(draft.lessonLanguages[0].content).toBe('<p>Open Acme to begin.</p>');
  });

  it('renames an HTML-escaped name in lesson HTML and escapes the new one there', () => {
    const renamed = renameProductInDraft(starterDraft('AT&T Labs', 'AT&amp;T Labs'), 'AT&T Labs', 'R&D <Lab>');
    const draft = renamed?.draft as ReturnType<typeof starterDraft>['draft'];

    expect(draft.course.description).toBe('Learn R&D <Lab>.');
    expect(draft.lessonLanguages[0].content).toBe('<p>Open R&amp;D &lt;Lab&gt; to begin.</p>');
  });

  it('returns null when the name does not appear', () => {
    expect(renameProductInDraft(starterDraft('Acme', 'Acme'), 'Globex', 'Initech')).toBeNull();
  });
});

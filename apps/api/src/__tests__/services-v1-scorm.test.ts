import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/services/v1/shared', () => ({
  assertAutomationActor: vi.fn(),
  assertCourseTeamAccess: vi.fn(),
  assertOrgAdmin: vi.fn(),
  assertOrgTeamMember: vi.fn(),
  assertProfileBelongsToOrganization: vi.fn(),
  toPublicApiPagination: (page: number, limit: number, total: number) => ({
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit)
  })
}));
vi.mock('@api/services/activity/plan', () => ({ assertActivityKindAllowed: vi.fn() }));
vi.mock('@api/services/activity/activity-settings', () => ({ saveActivitySettings: vi.fn() }));
vi.mock('@api/services/activity/results', () => ({ getCourseStudentProfileIds: vi.fn() }));
vi.mock('@api/services/v1/courses/course', () => ({ updatePublicApiCourseService: vi.fn() }));
vi.mock('@cio/core/services/activity/activity', () => ({
  createActivity: vi.fn(),
  deleteActivityService: vi.fn(),
  getActivity: vi.fn(),
  getActivityLearnerResult: vi.fn(),
  getActivityResults: vi.fn(),
  getActivityWithEditorData: vi.fn(),
  resetActivityLearner: vi.fn(),
  updateActivityService: vi.fn()
}));
vi.mock('@cio/core/services/activity/providers', () => ({
  attachScormPackage: vi.fn(),
  detachScormPackage: vi.fn()
}));
vi.mock('@cio/core/services/activity/packages', () => ({
  createScormPackage: vi.fn(),
  createScormPackageVersion: vi.fn(),
  getScormPackage: vi.fn(),
  getScormPackageDownloadUrl: vi.fn(),
  makeScormPackageVersionCurrent: vi.fn(),
  processScormPackageVersion: vi.fn()
}));
vi.mock('@cio/core/services/activity/courses', () => ({ createCoursesFromPackages: vi.fn() }));
vi.mock('@cio/core/services/assets/assets', () => ({ listOrganizationAssetsService: vi.fn() }));

import { AppError } from '@api/utils/errors';
import {
  assertAutomationActor,
  assertCourseTeamAccess,
  assertOrgAdmin,
  assertOrgTeamMember,
  assertProfileBelongsToOrganization
} from '@api/services/v1/shared';
import { assertActivityKindAllowed } from '@api/services/activity/plan';
import { saveActivitySettings } from '@api/services/activity/activity-settings';
import { getCourseStudentProfileIds } from '@api/services/activity/results';
import { updatePublicApiCourseService } from '@api/services/v1/courses/course';
import {
  createActivity,
  deleteActivityService,
  getActivity,
  getActivityResults,
  getActivityWithEditorData,
  resetActivityLearner,
  updateActivityService
} from '@cio/core/services/activity/activity';
import { attachScormPackage, detachScormPackage } from '@cio/core/services/activity/providers';
import {
  createScormPackage,
  createScormPackageVersion,
  getScormPackage,
  makeScormPackageVersionCurrent,
  processScormPackageVersion
} from '@cio/core/services/activity/packages';
import { createCoursesFromPackages } from '@cio/core/services/activity/courses';
import { listOrganizationAssetsService } from '@cio/core/services/assets/assets';
import {
  attachPublicApiCourseActivityPackageService,
  convertPublicApiCourseToStandardService,
  createPublicApiCourseActivityService,
  deletePublicApiCourseActivityService,
  detachPublicApiCourseActivityPackageService,
  exportPublicApiCourseActivityResultsService,
  getPublicApiCourseActivityLearnerResultService,
  getPublicApiCourseActivityService,
  listPublicApiCourseActivityResultsService,
  resetPublicApiCourseActivityLearnerService,
  updatePublicApiCourseActivityService,
  updatePublicApiCourseActivitySettingsService
} from '@api/services/v1/courses/activities';
import {
  createPublicApiCoursesFromScormPackagesService,
  createPublicApiScormPackageService,
  createPublicApiScormPackageVersionService,
  getPublicApiScormPackageService,
  listPublicApiScormPackagesService,
  makePublicApiScormPackageVersionCurrentService,
  processPublicApiScormPackageVersionService
} from '@api/services/v1/scorm/packages';

const ORG_ID = 'org-1';
const ACTOR_ID = 'actor-1';
const COURSE_ID = 'course-1';
const ACTIVITY_ID = 'activity-1';
const PROFILE_ID = 'profile-1';
const ASSET_ID = 'asset-1';
const VERSION_ID = 'version-1';
const params = { courseId: COURSE_ID, activityId: ACTIVITY_ID };
const learnerParams = { ...params, profileId: PROFILE_ID };

const activityRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: ACTIVITY_ID,
    courseId: COURSE_ID,
    sectionId: null,
    kind: 'scorm',
    title: 'Safety',
    instructions: null,
    slug: 'safety',
    order: 1,
    isUnlocked: true,
    sourceId: 'source-secret',
    createdByProfileId: ACTOR_ID,
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
    ...overrides
  }) as never;

const versionRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: VERSION_ID,
    assetId: ASSET_ID,
    versionNumber: 1,
    isCurrent: true,
    status: 'ready',
    format: 'scorm12',
    title: 'Safety',
    warnings: [],
    error: null,
    uploadKey: 'scorm/secret.zip',
    contentPrefix: 'scorm/secret/1',
    processingJobId: 'job-secret',
    zipBytes: 10,
    extractedBytes: 20,
    fileCount: 3,
    contentSha256: 'abc',
    processedAt: null,
    replacedAt: null,
    archivedAt: null,
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
    ...overrides
  }) as never;

const assetRow = () =>
  ({
    id: ASSET_ID,
    title: 'Safety',
    description: null,
    status: 'active',
    byteSize: 30,
    storageKey: 'scorm/secret',
    createdAt: '2026-12-01',
    updatedAt: null
  }) as never;

beforeEach(() => {
  vi.resetAllMocks();
});

describe('services/v1/courses/activities', () => {
  it('creates an activity for a course team member after the plan check', async () => {
    vi.mocked(createActivity).mockResolvedValue(activityRow());

    const result = await createPublicApiCourseActivityService(
      ORG_ID,
      ACTOR_ID,
      { courseId: COURSE_ID },
      { kind: 'scorm', title: 'Safety' }
    );

    expect(assertCourseTeamAccess).toHaveBeenCalledWith(ORG_ID, ACTOR_ID, COURSE_ID);
    expect(assertActivityKindAllowed).toHaveBeenCalledWith(ORG_ID, 'scorm');
    expect(createActivity).toHaveBeenCalledWith(COURSE_ID, { kind: 'scorm', title: 'Safety' }, ACTOR_ID);
    expect(result).not.toHaveProperty('sourceId');
    expect(result).not.toHaveProperty('createdByProfileId');
  });

  it('creates nothing when the plan refuses SCORM or the actor is not on the course team', async () => {
    vi.mocked(assertActivityKindAllowed).mockRejectedValue(new AppError('paid plan', 'UPGRADE_REQUIRED', 403));

    await expect(
      createPublicApiCourseActivityService(ORG_ID, ACTOR_ID, { courseId: COURSE_ID }, { kind: 'scorm', title: '' })
    ).rejects.toMatchObject({ code: 'UPGRADE_REQUIRED' });

    vi.mocked(assertCourseTeamAccess).mockRejectedValue(new AppError('Forbidden', 'FORBIDDEN', 403));

    await expect(
      createPublicApiCourseActivityService(ORG_ID, ACTOR_ID, { courseId: COURSE_ID }, { kind: 'scorm', title: '' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(createActivity).not.toHaveBeenCalled();
  });

  it('keeps the package storage keys out of the activity detail', async () => {
    vi.mocked(getActivityWithEditorData).mockResolvedValue({
      activity: activityRow(),
      editor: {
        available: true,
        kind: 'scorm',
        settings: { completionRule: 'auto', allowRetakes: false, moduleOrder: 'free', completionModules: 'all' },
        package: {
          asset: assetRow(),
          versions: [versionRow()],
          currentVersion: versionRow(),
          units: [],
          versionStats: [{ versionId: VERSION_ID, unitCount: 2, firstPassMark: 80 }],
          attemptCounts: { inProgress: 1, stale: 0, staleVersionNumber: null, orphaned: 0 }
        }
      }
    } as never);

    const result = await getPublicApiCourseActivityService(ORG_ID, ACTOR_ID, params);
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain('secret');
    expect(result.editor).toMatchObject({ available: true, package: { attemptCounts: { inProgress: 1 } } });
  });

  it('reports an unavailable editor without package fields', async () => {
    vi.mocked(getActivityWithEditorData).mockResolvedValue({
      activity: activityRow(),
      editor: { available: false, message: 'Not here' }
    } as never);

    const result = await getPublicApiCourseActivityService(ORG_ID, ACTOR_ID, params);

    expect(result.editor).toEqual({ available: false, message: 'Not here' });
  });

  it('checks the plan against the stored kind when updating, saving settings and attaching a package', async () => {
    vi.mocked(getActivity).mockResolvedValue(activityRow());
    vi.mocked(attachScormPackage).mockResolvedValue({ title: 'Safety' });
    vi.mocked(updateActivityService).mockResolvedValue(activityRow());

    await updatePublicApiCourseActivityService(ORG_ID, ACTOR_ID, params, { title: 'New' });
    await updatePublicApiCourseActivitySettingsService(ORG_ID, ACTOR_ID, params, {
      completionRule: 'auto',
      allowRetakes: true,
      moduleOrder: 'free',
      completionModules: 'all'
    });
    const attached = await attachPublicApiCourseActivityPackageService(ORG_ID, ACTOR_ID, params, {
      assetId: ASSET_ID
    });

    expect(assertActivityKindAllowed).toHaveBeenCalledTimes(3);
    expect(saveActivitySettings).toHaveBeenCalledWith(
      COURSE_ID,
      ACTIVITY_ID,
      expect.objectContaining({ allowRetakes: true })
    );
    expect(attachScormPackage).toHaveBeenCalledWith(ACTIVITY_ID, ASSET_ID, ORG_ID, ACTOR_ID);
    expect(attached).toEqual({ activityId: ACTIVITY_ID, assetId: ASSET_ID, title: 'Safety' });
  });

  it('does not gate detach, delete, results or reset behind the plan', async () => {
    vi.mocked(getActivity).mockResolvedValue(activityRow());
    vi.mocked(deleteActivityService).mockResolvedValue(activityRow());
    vi.mocked(resetActivityLearner).mockResolvedValue({ attempts: 2, completions: 1 });

    await detachPublicApiCourseActivityPackageService(ORG_ID, ACTOR_ID, params);
    await deletePublicApiCourseActivityService(ORG_ID, ACTOR_ID, params);
    const reset = await resetPublicApiCourseActivityLearnerService(ORG_ID, ACTOR_ID, learnerParams);

    expect(detachScormPackage).toHaveBeenCalledWith(ACTIVITY_ID);
    expect(deleteActivityService).toHaveBeenCalledWith(COURSE_ID, ACTIVITY_ID);
    expect(reset).toEqual({ attempts: 2, completions: 1 });
    expect(assertActivityKindAllowed).not.toHaveBeenCalled();
    expect(assertProfileBelongsToOrganization).toHaveBeenCalledWith(ORG_ID, PROFILE_ID);
  });

  it('refuses a learner from another organization without reading or resetting anything', async () => {
    vi.mocked(assertProfileBelongsToOrganization).mockRejectedValue(new AppError('not found', 'NOT_FOUND', 404));

    await expect(getPublicApiCourseActivityLearnerResultService(ORG_ID, ACTOR_ID, learnerParams)).rejects.toMatchObject(
      {
        statusCode: 404
      }
    );
    await expect(resetPublicApiCourseActivityLearnerService(ORG_ID, ACTOR_ID, learnerParams)).rejects.toMatchObject({
      statusCode: 404
    });
    expect(resetActivityLearner).not.toHaveBeenCalled();
  });

  it('lists results for the course students with real pagination', async () => {
    vi.mocked(getCourseStudentProfileIds).mockResolvedValue(['p1', 'p2']);
    vi.mocked(getActivityResults).mockResolvedValue({
      learners: [{ profileId: 'p1' }],
      summary: { enrolled: 2, started: 1, completed: 0, passed: 0, averageScore: null },
      total: 41
    } as never);

    const result = await listPublicApiCourseActivityResultsService(ORG_ID, ACTOR_ID, params, {
      page: 2,
      limit: 20,
      sort: 'score',
      direction: 'asc'
    });

    expect(getActivityResults).toHaveBeenCalledWith(COURSE_ID, ACTIVITY_ID, ['p1', 'p2'], {
      page: 2,
      limit: 20,
      sort: 'score',
      direction: 'asc'
    });
    expect(result.pagination).toEqual({ page: 2, limit: 20, total: 41, totalPages: 3 });
  });

  it('exports every page as quoted CSV and defuses formulas', async () => {
    vi.mocked(getCourseStudentProfileIds).mockResolvedValue(['p1']);
    const row = (index: number, fullname: string | null) => ({
      profileId: `p${index}`,
      fullname,
      email: `p${index}@example.com`,
      status: 'completed',
      passFail: 'passed',
      scorePercent: 90,
      bestScorePercent: 95,
      timeSpentSeconds: 60,
      attempts: 1,
      lastLaunchedAt: null
    });
    const firstPage = Array.from({ length: 100 }, (_, index) => row(index, `Ada "${index}"`));
    vi.mocked(getActivityResults)
      .mockResolvedValueOnce({ learners: firstPage, summary: {}, total: 101 } as never)
      .mockResolvedValueOnce({ learners: [row(100, '=SUM(A1)')], summary: {}, total: 101 } as never);

    const result = await exportPublicApiCourseActivityResultsService(ORG_ID, ACTOR_ID, params, {
      sort: 'name',
      direction: 'asc'
    });
    const lines = result.csv.split('\r\n');

    expect(getActivityResults).toHaveBeenCalledTimes(2);
    expect(lines).toHaveLength(102);
    expect(lines[0]).toContain('"profileId","name","email"');
    expect(lines[1]).toContain('"Ada ""0"""');
    expect(lines[101]).toContain('"\t=SUM(A1)"');
    expect(result).toMatchObject({ fileName: 'scorm-results.csv', mimeType: 'text/csv' });
  });

  it('converts a course to standard through the course update after the team check', async () => {
    vi.mocked(updatePublicApiCourseService).mockResolvedValue({ course: { id: COURSE_ID } } as never);

    const result = await convertPublicApiCourseToStandardService(ORG_ID, ACTOR_ID, { courseId: COURSE_ID });

    expect(assertCourseTeamAccess).toHaveBeenCalledWith(ORG_ID, ACTOR_ID, COURSE_ID);
    expect(updatePublicApiCourseService).toHaveBeenCalledWith(
      ORG_ID,
      ACTOR_ID,
      { courseId: COURSE_ID },
      { format: 'standard' }
    );
    expect(result).toEqual({ id: COURSE_ID, format: 'standard' });
  });
});

describe('services/v1/scorm/packages', () => {
  it('lists active SCORM assets of the organization for an org team member', async () => {
    vi.mocked(listOrganizationAssetsService).mockResolvedValue({
      items: [assetRow()],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1
    } as never);

    const result = await listPublicApiScormPackagesService(ORG_ID, ACTOR_ID, { page: 1, limit: 20, search: 'saf' });

    expect(assertOrgTeamMember).toHaveBeenCalledWith(ORG_ID, ACTOR_ID);
    expect(listOrganizationAssetsService).toHaveBeenCalledWith(
      ORG_ID,
      expect.objectContaining({ kind: 'scorm', status: 'active', search: 'saf' })
    );
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(result.pagination.total).toBe(1);
  });

  it('refuses a non-team actor before reading a package', async () => {
    vi.mocked(assertOrgTeamMember).mockRejectedValue(new AppError('Forbidden', 'FORBIDDEN', 403));

    await expect(getPublicApiScormPackageService(ORG_ID, ACTOR_ID, { assetId: ASSET_ID })).rejects.toMatchObject({
      statusCode: 403
    });
    expect(getScormPackage).not.toHaveBeenCalled();
  });

  it('returns the version history without storage keys', async () => {
    vi.mocked(getScormPackage).mockResolvedValue({
      asset: assetRow(),
      versions: [versionRow()],
      currentVersion: versionRow(),
      units: [],
      versionStats: [],
      usedBy: [{ activityId: ACTIVITY_ID, courseId: COURSE_ID, title: 'Safety' }]
    } as never);

    const result = await getPublicApiScormPackageService(ORG_ID, ACTOR_ID, { assetId: ASSET_ID });

    expect(getScormPackage).toHaveBeenCalledWith(ORG_ID, ASSET_ID);
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(result.versions).toHaveLength(1);
  });

  it('checks the plan on create, version, process and make-current but not on reads', async () => {
    vi.mocked(createScormPackage).mockResolvedValue({
      asset: assetRow(),
      version: versionRow(),
      uploadUrl: 'https://upload',
      uploadKey: 'scorm/secret.zip'
    } as never);
    vi.mocked(createScormPackageVersion).mockResolvedValue({
      unchanged: false,
      version: versionRow(),
      uploadUrl: 'https://upload',
      uploadKey: 'scorm/secret.zip'
    });
    vi.mocked(processScormPackageVersion).mockResolvedValue({
      version: versionRow(),
      jobId: 'job-1',
      status: 'queued',
      stage: null
    });
    vi.mocked(makeScormPackageVersionCurrent).mockResolvedValue({
      version: versionRow(),
      closedAttempts: 3
    });

    const created = await createPublicApiScormPackageService(ORG_ID, ACTOR_ID, { fileName: 'a.zip', fileSize: 10 });
    await createPublicApiScormPackageVersionService(ORG_ID, ACTOR_ID, { assetId: ASSET_ID }, { fileSize: 10 });
    const processed = await processPublicApiScormPackageVersionService(ORG_ID, ACTOR_ID, {
      assetId: ASSET_ID,
      versionId: VERSION_ID
    });
    const current = await makePublicApiScormPackageVersionCurrentService(
      ORG_ID,
      ACTOR_ID,
      { assetId: ASSET_ID, versionId: VERSION_ID },
      { closeOpenAttempts: true }
    );

    expect(assertActivityKindAllowed).toHaveBeenCalledTimes(4);
    expect(assertAutomationActor).toHaveBeenCalled();
    expect(created.uploadUrl).toBe('https://upload');
    expect(JSON.stringify(created)).not.toContain('secret');
    expect(processed.jobId).toBe('job-1');
    expect(current).toMatchObject({ closedAttempts: 3, reopenedAttempts: 0 });
  });

  it('requires an org admin to create courses from packages', async () => {
    vi.mocked(createCoursesFromPackages).mockResolvedValue([]);

    await createPublicApiCoursesFromScormPackagesService(ORG_ID, ACTOR_ID, {
      assetIds: [ASSET_ID],
      courseType: 'SELF_PACED'
    });

    expect(assertOrgAdmin).toHaveBeenCalledWith(ORG_ID, ACTOR_ID);
    expect(assertActivityKindAllowed).toHaveBeenCalledWith(ORG_ID, 'scorm');
    expect(createCoursesFromPackages).toHaveBeenCalledWith(ORG_ID, ACTOR_ID, expect.any(Object));

    vi.mocked(assertOrgAdmin).mockRejectedValue(new AppError('Forbidden', 'FORBIDDEN', 403));
    vi.mocked(createCoursesFromPackages).mockClear();

    await expect(
      createPublicApiCoursesFromScormPackagesService(ORG_ID, ACTOR_ID, {
        assetIds: [ASSET_ID],
        courseType: 'SELF_PACED'
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(createCoursesFromPackages).not.toHaveBeenCalled();
  });
});

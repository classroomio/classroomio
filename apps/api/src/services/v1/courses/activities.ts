import type {
  TPublicApiAttachCourseActivityPackage,
  TPublicApiCourseActivityLearnerParam,
  TPublicApiCourseActivityParam,
  TPublicApiCourseActivityResultsExportQuery,
  TPublicApiCourseActivityResultsQuery,
  TPublicApiCourseParam,
  TPublicApiCreateCourseActivity,
  TPublicApiUpdateCourseActivity,
  TPublicApiUpdateCourseActivitySettings
} from '@cio/utils/validation/public-api';
import type { TCourseActivity } from '@cio/db/types';
import type { TActivityKind } from '@cio/utils/constants/activity';
import type { ActivityEditorData, ActivityLearnerSummary } from '@cio/core/services/activity/providers';

import { toExportMatrix, type ExportDocument } from '@cio/utils/export';
import {
  createActivity,
  deleteActivityService,
  getActivity,
  getActivityLearnerResult,
  getActivityResults,
  getActivityWithEditorData,
  resetActivityLearner,
  updateActivityService
} from '@cio/core/services/activity/activity';
import { attachScormPackage, detachScormPackage } from '@cio/core/services/activity/providers';
import { updatePublicApiCourseService } from '@api/services/v1/courses/course';
import { assertActivityKindAllowed } from '@api/services/activity/plan';
import { saveActivitySettings } from '@api/services/activity/activity-settings';
import { getCourseStudentProfileIds } from '@api/services/activity/results';
import {
  assertAutomationActor,
  assertCourseTeamAccess,
  assertProfileBelongsToOrganization,
  toPublicApiPagination
} from '../shared';
import { toPublicScormAsset, toPublicScormUnit, toPublicScormVersion } from '../scorm/packages';

const EXPORT_PAGE_SIZE = 100;

export function toPublicCourseActivity(activity: TCourseActivity) {
  return {
    id: activity.id,
    courseId: activity.courseId,
    sectionId: activity.sectionId,
    kind: activity.kind,
    title: activity.title,
    instructions: activity.instructions,
    slug: activity.slug,
    order: activity.order,
    isUnlocked: activity.isUnlocked,
    createdAt: activity.createdAt,
    updatedAt: activity.updatedAt
  };
}

function toPublicActivityEditor(editor: ActivityEditorData) {
  if (!editor.available) return { available: false, message: editor.message };

  const attached = editor.package;

  return {
    available: true,
    kind: editor.kind,
    settings: editor.settings,
    package: attached
      ? {
          asset: toPublicScormAsset(attached.asset),
          versions: attached.versions.map(toPublicScormVersion),
          currentVersion: attached.currentVersion ? toPublicScormVersion(attached.currentVersion) : null,
          units: attached.units.map(toPublicScormUnit),
          versionStats: attached.versionStats,
          attemptCounts: attached.attemptCounts
        }
      : null
  };
}

export async function createPublicApiCourseActivityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam,
  payload: TPublicApiCreateCourseActivity
) {
  assertAutomationActor(actorId);
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await assertActivityKindAllowed(orgId, payload.kind);

  return toPublicCourseActivity(await createActivity(params.courseId, payload, actorId));
}

export async function getPublicApiCourseActivityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityParam
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);

  const { activity, editor } = await getActivityWithEditorData(params.courseId, params.activityId);

  return { activity: toPublicCourseActivity(activity), editor: toPublicActivityEditor(editor) };
}

export async function updatePublicApiCourseActivityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityParam,
  payload: TPublicApiUpdateCourseActivity
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);

  const existing = await getActivity(params.courseId, params.activityId);
  await assertActivityKindAllowed(orgId, existing.kind as TActivityKind);

  return toPublicCourseActivity(await updateActivityService(params.courseId, params.activityId, payload));
}

export async function updatePublicApiCourseActivitySettingsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityParam,
  payload: TPublicApiUpdateCourseActivitySettings
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);

  const existing = await getActivity(params.courseId, params.activityId);
  await assertActivityKindAllowed(orgId, existing.kind as TActivityKind);
  await saveActivitySettings(params.courseId, params.activityId, payload);

  return { activityId: params.activityId };
}

export async function attachPublicApiCourseActivityPackageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityParam,
  payload: TPublicApiAttachCourseActivityPackage
) {
  assertAutomationActor(actorId);
  await assertCourseTeamAccess(orgId, actorId, params.courseId);

  const existing = await getActivity(params.courseId, params.activityId);
  await assertActivityKindAllowed(orgId, existing.kind as TActivityKind);

  const attached = await attachScormPackage(params.activityId, payload.assetId, orgId, actorId);

  return { activityId: params.activityId, assetId: payload.assetId, title: attached.title };
}

export async function detachPublicApiCourseActivityPackageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityParam
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await getActivity(params.courseId, params.activityId);
  await detachScormPackage(params.activityId);

  return { activityId: params.activityId };
}

export async function deletePublicApiCourseActivityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityParam
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await deleteActivityService(params.courseId, params.activityId);

  return { activityId: params.activityId };
}

export async function listPublicApiCourseActivityResultsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityParam,
  query: TPublicApiCourseActivityResultsQuery
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);

  const studentProfileIds = await getCourseStudentProfileIds(params.courseId);
  const result = await getActivityResults(params.courseId, params.activityId, studentProfileIds, query);

  return {
    items: result.learners,
    summary: result.summary,
    pagination: toPublicApiPagination(query.page, query.limit, result.total)
  };
}

export async function getPublicApiCourseActivityLearnerResultService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityLearnerParam
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await assertProfileBelongsToOrganization(orgId, params.profileId);

  return getActivityLearnerResult(params.courseId, params.activityId, params.profileId);
}

export async function resetPublicApiCourseActivityLearnerService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityLearnerParam
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await assertProfileBelongsToOrganization(orgId, params.profileId);

  return resetActivityLearner(params.courseId, params.activityId, params.profileId);
}

function toCsv(document: ExportDocument<ActivityLearnerSummary>): string {
  const { head, body } = toExportMatrix(document);
  const quote = (cell: string | number) => `"${String(cell).replaceAll('"', '""')}"`;

  return [head, ...body].map((row) => row.map(quote).join(',')).join('\r\n');
}

export async function exportPublicApiCourseActivityResultsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseActivityParam,
  query: TPublicApiCourseActivityResultsExportQuery
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);

  const studentProfileIds = await getCourseStudentProfileIds(params.courseId);
  const rows: ActivityLearnerSummary[] = [];

  for (let page = 1; ; page += 1) {
    const result = await getActivityResults(params.courseId, params.activityId, studentProfileIds, {
      ...query,
      page,
      limit: EXPORT_PAGE_SIZE
    });
    rows.push(...result.learners);

    if (result.learners.length < EXPORT_PAGE_SIZE) break;
  }

  const csv = toCsv({
    filename: 'scorm-results',
    title: 'SCORM results',
    columns: [
      { key: 'profileId', header: 'profileId', value: (row) => row.profileId },
      { key: 'name', header: 'name', value: (row) => row.fullname },
      { key: 'email', header: 'email', value: (row) => row.email },
      { key: 'status', header: 'status', value: (row) => row.status },
      { key: 'passFail', header: 'passFail', value: (row) => row.passFail },
      { key: 'scorePercent', header: 'scorePercent', value: (row) => row.scorePercent },
      { key: 'bestScorePercent', header: 'bestScorePercent', value: (row) => row.bestScorePercent },
      { key: 'timeSpentSeconds', header: 'timeSpentSeconds', value: (row) => row.timeSpentSeconds },
      { key: 'attempts', header: 'attempts', value: (row) => row.attempts },
      { key: 'lastLaunchedAt', header: 'lastLaunchedAt', value: (row) => row.lastLaunchedAt }
    ],
    rows
  });

  return { fileName: 'scorm-results.csv', mimeType: 'text/csv' as const, csv };
}

export async function convertPublicApiCourseToStandardService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);

  const { course } = await updatePublicApiCourseService(orgId, actorId, params, { format: 'standard' });

  return { id: course.id, format: 'standard' as const };
}

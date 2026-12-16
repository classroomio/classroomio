import type {
  TPublicApiCourseExerciseParam,
  TPublicApiCourseSubmissionParam,
  TPublicApiReviewSubmissionOriginality,
  TPublicApiSubmissionOriginalitySourceParam,
  TPublicApiUpdateExerciseOriginalitySettings
} from '@cio/utils/validation/public-api';
import {
  getExerciseOriginalityClusters,
  getExerciseOriginalityOverview,
  getExerciseOriginalitySettings,
  getSubmissionOriginalityReport,
  getSubmissionOriginalitySource,
  recheckExerciseOriginality,
  recheckSubmissionOriginality,
  reviewSubmissionOriginality,
  updateExerciseOriginalitySettings
} from '@api/services/integrity';
import {
  assertAutomationActor,
  assertCourseBelongsToOrganization,
  assertCourseGrader,
  assertCourseTeamAccess
} from '../shared';
import { assertExerciseBelongsToCourse } from './exercises';

async function assertGraderOfCourse(orgId: string, actorId: string | null, courseId: string): Promise<string> {
  assertAutomationActor(actorId);
  await assertCourseBelongsToOrganization(orgId, courseId);
  await assertCourseGrader(courseId, actorId);

  return actorId;
}

export async function getSubmissionOriginalityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseSubmissionParam
) {
  const viewerId = await assertGraderOfCourse(orgId, actorId, params.courseId);
  const report = await getSubmissionOriginalityReport(params.courseId, params.submissionId, viewerId);
  if (!report.check) return { ...report, check: null };

  const { engineVersion: _engineVersion, ...check } = report.check;

  return { ...report, check };
}

export async function getSubmissionOriginalitySourceService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiSubmissionOriginalitySourceParam
) {
  const viewerId = await assertGraderOfCourse(orgId, actorId, params.courseId);

  return getSubmissionOriginalitySource(params.courseId, params.submissionId, params.matchId, viewerId);
}

export async function recheckSubmissionOriginalityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseSubmissionParam
) {
  const viewerId = await assertGraderOfCourse(orgId, actorId, params.courseId);

  return recheckSubmissionOriginality(params.courseId, params.submissionId, viewerId);
}

export async function reviewSubmissionOriginalityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseSubmissionParam,
  payload: TPublicApiReviewSubmissionOriginality
) {
  const viewerId = await assertGraderOfCourse(orgId, actorId, params.courseId);

  return reviewSubmissionOriginality(params.courseId, params.submissionId, payload, viewerId);
}

export async function getExerciseOriginalityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseExerciseParam
) {
  await assertGraderOfCourse(orgId, actorId, params.courseId);
  await assertExerciseBelongsToCourse(params.courseId, params.exerciseId);

  return getExerciseOriginalityOverview(params.courseId, params.exerciseId);
}

export async function getExerciseOriginalityClustersService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseExerciseParam
) {
  await assertGraderOfCourse(orgId, actorId, params.courseId);
  await assertExerciseBelongsToCourse(params.courseId, params.exerciseId);

  return getExerciseOriginalityClusters(params.courseId, params.exerciseId);
}

export async function recheckExerciseOriginalityService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseExerciseParam
) {
  const viewerId = await assertGraderOfCourse(orgId, actorId, params.courseId);
  await assertExerciseBelongsToCourse(params.courseId, params.exerciseId);

  return recheckExerciseOriginality(params.courseId, params.exerciseId, viewerId);
}

export async function getExerciseOriginalitySettingsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseExerciseParam
) {
  await assertGraderOfCourse(orgId, actorId, params.courseId);
  await assertExerciseBelongsToCourse(params.courseId, params.exerciseId);

  return getExerciseOriginalitySettings(params.courseId, params.exerciseId);
}

export async function updateExerciseOriginalitySettingsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseExerciseParam,
  payload: TPublicApiUpdateExerciseOriginalitySettings
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await assertExerciseBelongsToCourse(params.courseId, params.exerciseId);

  return updateExerciseOriginalitySettings(params.courseId, params.exerciseId, payload);
}

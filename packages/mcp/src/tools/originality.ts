import {
  ZPublicApiCourseExerciseParam,
  ZPublicApiCourseSubmissionParam,
  ZPublicApiReviewSubmissionOriginality,
  ZPublicApiSubmissionOriginalitySourceParam,
  ZPublicApiUpdateExerciseOriginalitySettings,
  ZPublicApiUpdateOriginalitySettings
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { withNotes } from './tool-text';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const UPDATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
const ACTION: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };

const GRADER_RULE =
  'the API key creator must be a course tutor/admin, an org tutor mentoring a cohort with the course, or an org admin';
const COURSE_TEAM_RULE = 'the API key creator must be a course tutor/admin or an org admin';
const ORG_ADMIN_RULE = 'the API key creator must be an org admin';
const PLAN_NOTE = 'Needs the Enterprise plan, otherwise 403 UPGRADE_REQUIRED.';
const WEB_CREDITS_NOTE =
  'Each web search costs 3,000 AI credits and a check runs at most 8; a check starting with fewer than 24,000 credits left skips web sources (webStatus insufficient_credits).';

export const ZGetSubmissionOriginalityToolInput = ZPublicApiCourseSubmissionParam;
export const ZGetSubmissionOriginalitySourceToolInput = ZPublicApiSubmissionOriginalitySourceParam;
export const ZRecheckSubmissionOriginalityToolInput = ZPublicApiCourseSubmissionParam;
export const ZReviewSubmissionOriginalityToolInput = ZPublicApiReviewSubmissionOriginality.safeExtend(
  ZPublicApiCourseSubmissionParam.shape
);
export const ZGetExerciseOriginalityToolInput = ZPublicApiCourseExerciseParam;
export const ZRecheckExerciseOriginalityToolInput = ZPublicApiCourseExerciseParam;
export const ZGetExerciseOriginalitySettingsToolInput = ZPublicApiCourseExerciseParam;
export const ZUpdateExerciseOriginalitySettingsToolInput = ZPublicApiUpdateExerciseOriginalitySettings.safeExtend(
  ZPublicApiCourseExerciseParam.shape
);
export const ZGetExerciseOriginalityClustersToolInput = ZPublicApiCourseExerciseParam;
export const ZUpdateOriginalitySettingsToolInput = ZPublicApiUpdateOriginalitySettings;

const exerciseSettingsShape = {
  ...ZUpdateExerciseOriginalitySettingsToolInput.shape,
  webSourcesEnabled: withNotes(ZUpdateExerciseOriginalitySettingsToolInput.shape.webSourcesEnabled, [
    'An exercise can only turn web sources off; the organization setting must be on for them to run.'
  ]),
  processEvidenceEnabled: withNotes(ZUpdateExerciseOriginalitySettingsToolInput.shape.processEvidenceEnabled, [
    'Students see a notice before writing. The report then returns writingTraces for essay answers.'
  ])
};
const orgSettingsShape = {
  ...ZUpdateOriginalitySettingsToolInput.shape,
  webSourcesEnabled: withNotes(ZUpdateOriginalitySettingsToolInput.shape.webSourcesEnabled, [WEB_CREDITS_NOTE]),
  processEvidenceEnabled: withNotes(ZUpdateOriginalitySettingsToolInput.shape.processEvidenceEnabled, [
    'Each exercise must also opt in with update_exercise_originality_settings.'
  ])
};

const shape = (schema: { shape: unknown }) => schema.shape as unknown as ZodRawShapeCompat;

export function registerOriginalityTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'get_originality_settings',
    `Get the organization's Originality (similarity check) settings and whether its plan includes Originality; ${ORG_ADMIN_RULE}.`,
    {},
    READ_ONLY,
    async () => jsonContent(await apiClient.getOriginalitySettings())
  );

  server.tool(
    'update_originality_settings',
    `Change the organization's Originality settings; omitted fields keep their values; ${ORG_ADMIN_RULE}. ${PLAN_NOTE}`,
    orgSettingsShape as unknown as ZodRawShapeCompat,
    UPDATE,
    async (args) =>
      jsonContent(await apiClient.updateOriginalitySettings(ZUpdateOriginalitySettingsToolInput.parse(args)))
  );

  server.tool(
    'get_exercise_originality_settings',
    `Get an exercise's Originality overrides and the settings that apply to it; ${GRADER_RULE}.`,
    shape(ZGetExerciseOriginalitySettingsToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, exerciseId } = ZGetExerciseOriginalitySettingsToolInput.parse(args);
      return jsonContent(await apiClient.getExerciseOriginalitySettings(courseId, exerciseId));
    }
  );

  server.tool(
    'update_exercise_originality_settings',
    `Change an exercise's Originality overrides; null follows the organization setting; ${COURSE_TEAM_RULE}. ${PLAN_NOTE}`,
    exerciseSettingsShape as unknown as ZodRawShapeCompat,
    UPDATE,
    async (args) => {
      const { courseId, exerciseId, ...fields } = ZUpdateExerciseOriginalitySettingsToolInput.parse(args);
      const payload = ZPublicApiUpdateExerciseOriginalitySettings.parse(fields);
      return jsonContent(await apiClient.updateExerciseOriginalitySettings(courseId, exerciseId, payload));
    }
  );

  server.tool(
    'get_submission_originality',
    `Get a submission's Originality report: similarity and reworded-passage scores, flags, checked text, matches with offsets (other submissions and web pages) and writing traces; ${GRADER_RULE}. Use get_submission_originality_source with a submission match id to read the matched text.`,
    shape(ZGetSubmissionOriginalityToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, submissionId } = ZGetSubmissionOriginalityToolInput.parse(args);
      return jsonContent(await apiClient.getSubmissionOriginality(courseId, submissionId));
    }
  );

  server.tool(
    'get_submission_originality_source',
    `Get the text of the submission a match points to, with the matched passages; the API key creator must be able to grade both courses (403 INTEGRITY_SOURCE_FORBIDDEN otherwise).`,
    shape(ZGetSubmissionOriginalitySourceToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, submissionId, matchId } = ZGetSubmissionOriginalitySourceToolInput.parse(args);
      return jsonContent(await apiClient.getSubmissionOriginalitySource(courseId, submissionId, matchId));
    }
  );

  server.tool(
    'recheck_submission_originality',
    `Queue a new Originality check of one submission; the report updates when it finishes; ${GRADER_RULE}. ${PLAN_NOTE}`,
    shape(ZRecheckSubmissionOriginalityToolInput),
    ACTION,
    async (args) => {
      const { courseId, submissionId } = ZRecheckSubmissionOriginalityToolInput.parse(args);
      return jsonContent(await apiClient.recheckSubmissionOriginality(courseId, submissionId));
    }
  );

  server.tool(
    'review_submission_originality',
    `Record your review of a submission's Originality report (no_concern, needs_follow_up, confirmed_concern or unreviewed); it never changes the grade; ${GRADER_RULE}. ${PLAN_NOTE}`,
    shape(ZReviewSubmissionOriginalityToolInput),
    UPDATE,
    async (args) => {
      const { courseId, submissionId, ...payload } = ZReviewSubmissionOriginalityToolInput.parse(args);
      return jsonContent(await apiClient.reviewSubmissionOriginality(courseId, submissionId, payload));
    }
  );

  server.tool(
    'get_exercise_originality_overview',
    `Get every submission of an exercise with its Originality scores and review status, plus the score distribution; ${GRADER_RULE}.`,
    shape(ZGetExerciseOriginalityToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, exerciseId } = ZGetExerciseOriginalityToolInput.parse(args);
      return jsonContent(await apiClient.getExerciseOriginalityOverview(courseId, exerciseId));
    }
  );

  server.tool(
    'get_exercise_originality_clusters',
    `Get groups of an exercise's submissions that share passages, with the shared words between each pair; ${GRADER_RULE}. An empty list with a status other than ok says why no groups were computed.`,
    shape(ZGetExerciseOriginalityClustersToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, exerciseId } = ZGetExerciseOriginalityClustersToolInput.parse(args);
      return jsonContent(await apiClient.getExerciseOriginalityClusters(courseId, exerciseId));
    }
  );

  server.tool(
    'recheck_exercise_originality',
    `Queue a new Originality check of every submission of an exercise, at most once every five minutes (429 otherwise); ${GRADER_RULE}. ${PLAN_NOTE}`,
    shape(ZRecheckExerciseOriginalityToolInput),
    ACTION,
    async (args) => {
      const { courseId, exerciseId } = ZRecheckExerciseOriginalityToolInput.parse(args);
      return jsonContent(await apiClient.recheckExerciseOriginality(courseId, exerciseId));
    }
  );
}

function jsonContent(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data)
      }
    ]
  };
}

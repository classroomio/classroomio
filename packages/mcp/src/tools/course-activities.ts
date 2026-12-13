import {
  ZPublicApiAttachCourseActivityPackage,
  ZPublicApiCourseActivityLearnerParam,
  ZPublicApiCourseActivityParam,
  ZPublicApiCourseActivityResultsExportQuery,
  ZPublicApiCourseActivityResultsQuery,
  ZPublicApiCourseParam,
  ZPublicApiCreateCourseActivity,
  ZPublicApiUpdateCourseActivity,
  ZPublicApiUpdateCourseActivitySettings
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const CREATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const UPDATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: false };

const COURSE_TEAM_RULE = 'the API key creator must be a course tutor/admin or an org admin';
const SCORM_PLAN_RULE = 'the plan must include SCORM';

export const ZCreateCourseActivityToolInput = ZPublicApiCreateCourseActivity.safeExtend({
  courseId: ZPublicApiCourseParam.shape.courseId
});
export const ZGetCourseActivityToolInput = ZPublicApiCourseActivityParam;
export const ZUpdateCourseActivityToolInput = ZPublicApiUpdateCourseActivity.safeExtend(
  ZPublicApiCourseActivityParam.shape
);
export const ZUpdateCourseActivitySettingsToolInput = ZPublicApiUpdateCourseActivitySettings.safeExtend(
  ZPublicApiCourseActivityParam.shape
);
export const ZAttachCourseActivityPackageToolInput = ZPublicApiAttachCourseActivityPackage.extend(
  ZPublicApiCourseActivityParam.shape
);
export const ZListCourseActivityResultsToolInput = ZPublicApiCourseActivityResultsQuery.extend(
  ZPublicApiCourseActivityParam.shape
);
export const ZExportCourseActivityResultsToolInput = ZPublicApiCourseActivityResultsExportQuery.extend(
  ZPublicApiCourseActivityParam.shape
);
export const ZCourseActivityLearnerToolInput = ZPublicApiCourseActivityLearnerParam;
export const ZConvertCourseToStandardToolInput = ZPublicApiCourseParam;

const shape = (schema: { shape: unknown }) => schema.shape as unknown as ZodRawShapeCompat;

export function registerCourseActivityTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'create_course_activity',
    `Add a SCORM activity to a course, then attach a package with attach_course_activity_package; ${COURSE_TEAM_RULE}, and ${SCORM_PLAN_RULE}. A public-type course cannot hold activities.`,
    shape(ZCreateCourseActivityToolInput),
    CREATE,
    async (args) => {
      const { courseId, ...payload } = ZCreateCourseActivityToolInput.parse(args);
      return jsonContent(await apiClient.createCourseActivity(courseId, payload));
    }
  );

  server.tool(
    'get_course_activity',
    `Get an activity with its settings, attached package, version history, modules and counts of attempts pinned to an older version; ${COURSE_TEAM_RULE}. Find activity ids with get_course_structure.`,
    shape(ZGetCourseActivityToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, activityId } = ZGetCourseActivityToolInput.parse(args);
      return jsonContent(await apiClient.getCourseActivity(courseId, activityId));
    }
  );

  server.tool(
    'update_course_activity',
    `Update an activity's title, instructions or isUnlocked; send only the fields to change; ${COURSE_TEAM_RULE}.`,
    shape(ZUpdateCourseActivityToolInput),
    UPDATE,
    async (args) => {
      const { courseId, activityId, ...payload } = ZUpdateCourseActivityToolInput.parse(args);
      return jsonContent(await apiClient.updateCourseActivity(courseId, activityId, payload));
    }
  );

  server.tool(
    'update_course_activity_settings',
    `Replace an activity's completion rule, minimum score, retakes, module order and completion scope; a field left out returns to its default, so send them all; ${COURSE_TEAM_RULE}. Students the new rule completes get their certificate and compliance updates.`,
    shape(ZUpdateCourseActivitySettingsToolInput),
    UPDATE,
    async (args) => {
      const { courseId, activityId, ...payload } = ZUpdateCourseActivitySettingsToolInput.parse(args);
      return jsonContent(await apiClient.updateCourseActivitySettings(courseId, activityId, payload));
    }
  );

  server.tool(
    'attach_course_activity_package',
    `Attach a library package with a ready version to an activity, replacing any attached one so learners on the old package restart; get assetId from list_scorm_packages or upload_scorm_package; ${COURSE_TEAM_RULE}.`,
    shape(ZAttachCourseActivityPackageToolInput),
    UPDATE,
    async (args) => {
      const { courseId, activityId, ...payload } = ZAttachCourseActivityPackageToolInput.parse(args);
      return jsonContent(await apiClient.attachCourseActivityPackage(courseId, activityId, payload));
    }
  );

  server.tool(
    'detach_course_activity_package',
    `Detach the package from an activity; the package stays in the library; ${COURSE_TEAM_RULE}.`,
    shape(ZGetCourseActivityToolInput),
    DESTRUCTIVE,
    async (args) => {
      const { courseId, activityId } = ZGetCourseActivityToolInput.parse(args);
      return jsonContent(await apiClient.detachCourseActivityPackage(courseId, activityId));
    }
  );

  server.tool(
    'delete_course_activity',
    `Permanently delete an activity with every learner's attempts and completions; ${COURSE_TEAM_RULE}. The activity of a single-activity course cannot be deleted. Ask the user first.`,
    shape(ZGetCourseActivityToolInput),
    DESTRUCTIVE,
    async (args) => {
      const { courseId, activityId } = ZGetCourseActivityToolInput.parse(args);
      return jsonContent(await apiClient.deleteCourseActivity(courseId, activityId));
    }
  );

  server.tool(
    'list_course_activity_results',
    `List each student's SCORM status, pass/fail, score, time and attempts, with a summary of the whole class; ${COURSE_TEAM_RULE}.`,
    shape(ZListCourseActivityResultsToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, activityId, ...query } = ZListCourseActivityResultsToolInput.parse(args);
      return jsonContent(await apiClient.listCourseActivityResults(courseId, activityId, query));
    }
  );

  server.tool(
    'export_course_activity_results',
    `Export every student's SCORM results as CSV text, the same table as the dashboard export; ${COURSE_TEAM_RULE}.`,
    shape(ZExportCourseActivityResultsToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, activityId, ...query } = ZExportCourseActivityResultsToolInput.parse(args);
      return jsonContent(await apiClient.exportCourseActivityResults(courseId, activityId, query));
    }
  );

  server.tool(
    'get_course_activity_student_results',
    `Get every attempt of one student on an activity with its modules, interactions and events; get profileId from list_course_activity_results; ${COURSE_TEAM_RULE}.`,
    shape(ZCourseActivityLearnerToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, activityId, profileId } = ZCourseActivityLearnerToolInput.parse(args);
      return jsonContent(await apiClient.getCourseActivityLearnerResults(courseId, activityId, profileId));
    }
  );

  server.tool(
    'reset_course_activity_student',
    `Delete one student's attempts and completion on an activity so they can start over; ${COURSE_TEAM_RULE}. Ask the user first.`,
    shape(ZCourseActivityLearnerToolInput),
    DESTRUCTIVE,
    async (args) => {
      const { courseId, activityId, profileId } = ZCourseActivityLearnerToolInput.parse(args);
      return jsonContent(await apiClient.resetCourseActivityLearner(courseId, activityId, profileId));
    }
  );

  server.tool(
    'convert_course_to_standard',
    `Convert a single-activity course into a standard course that can hold lessons and exercises; this cannot be undone; ${COURSE_TEAM_RULE}. Create a single-activity course with create_course (format single_activity) or create_courses_from_scorm_packages.`,
    shape(ZConvertCourseToStandardToolInput),
    UPDATE,
    async (args) => {
      const { courseId } = ZConvertCourseToStandardToolInput.parse(args);
      return jsonContent(await apiClient.convertCourseToStandard(courseId));
    }
  );
}

function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
}

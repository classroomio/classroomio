import { z } from 'zod';

import {
  ZAddLearningPathCourse,
  ZAddLearningPathEnrollmentRule,
  ZCreateLearningPath,
  ZLandingPage,
  ZLearningPathCourseParam,
  ZLearningPathIdentifier,
  ZPathMembersQuery,
  ZReorderLearningPathCourses,
  ZSetLearningPathTags,
  ZUpdateLearningPath,
  ZUpdateLearningPathCourse
} from '@cio/utils/validation/learning-path';
import { ZPublicApiSetLearningPathInviteLinkRevoked } from '@cio/utils/validation/public-api';

import {
  LEARNING_PATH_DUE_KINDS,
  LEARNING_PATH_REQUIREMENT_KINDS
} from '@cio/utils/functions/learning-path-course-rules';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';

export const ZGetLearningPathToolInput = z.object({
  pathId: ZLearningPathIdentifier
});
export const ZCreateLearningPathToolInput = ZCreateLearningPath.pick({
  name: true,
  description: true
});
export const ZUpdateLearningPathLandingPageToolInput = z.object({
  landingPage: ZLandingPage,
  pathId: ZLearningPathIdentifier
});
export const ZReorderLearningPathCoursesToolInput = ZReorderLearningPathCourses.safeExtend({
  pathId: ZLearningPathIdentifier
});
export const ZAddLearningPathCoursesToolInput = ZAddLearningPathCourse.safeExtend({
  pathId: ZLearningPathIdentifier
});
export const ZRemoveLearningPathCourseToolInput = ZLearningPathCourseParam.extend({
  pathId: ZLearningPathIdentifier
});
export const ZListOrgLearningPathsToolInput = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional()
});

const settings = ZUpdateLearningPath.shape;

export const ZUpdateLearningPathToolInput = z.object({
  pathId: ZLearningPathIdentifier,
  name: settings.name,
  description: settings.description,
  coverImage: settings.coverImage,
  coverImageAlt: settings.coverImageAlt.describe('Alt text for the cover image; null clears it'),
  sequentialUnlock: settings.sequentialUnlock.describe('Learners must finish each course before the next opens'),
  selfEnrollment: settings.selfEnrollment,
  isPrivate: settings.isPrivate.describe('Hide the path from the public catalog; invite link and staff only'),
  isPaused: settings.isPaused.describe('Pause access without removing anyone; progress is kept'),
  showAuthors: settings.showAuthors,
  showDuration: settings.showDuration,
  durationMinutesOverride: settings.durationMinutesOverride.describe(
    'Total duration in minutes shown to learners instead of the sum of course durations; null uses the sum'
  ),
  reminderDaysBefore: settings.reminderDaysBefore.describe('Days before a due date to email a reminder, e.g. [7, 1]'),
  overdueReminderEveryDays: settings.overdueReminderEveryDays,
  overdueReminderLimit: settings.overdueReminderLimit,
  replacesCourseCertificates: z
    .boolean()
    .optional()
    .describe('Learners who finish a course inside this path get only the path certificate')
});

const ZPathCourseToolBase = z.object({
  pathId: ZLearningPathIdentifier,
  courseId: z.string().uuid()
});
export const ZUpdateLearningPathCourseToolInput = z.object({
  ...ZPathCourseToolBase.shape,
  requirement: z
    .object({
      kind: z
        .enum(LEARNING_PATH_REQUIREMENT_KINDS)
        .describe(
          'course_completion (default); progress (needs minProgressPercent); exercise (needs exerciseId); progress_and_exercise (needs both); none (done once opened)'
        ),
      minProgressPercent: z.number().int().min(1).max(100).optional(),
      exerciseId: z.string().uuid().optional().describe('An exercise in this course'),
      passThreshold: z.number().int().min(1).max(100).optional().describe("Defaults to the exercise's own pass mark")
    })
    .optional(),
  isActive: z.boolean().optional().describe('false hides the course from learners without removing it'),
  dueKind: z
    .enum(LEARNING_PATH_DUE_KINDS)
    .optional()
    .describe('absolute needs dueDate; the relative kinds need dueDays'),
  dueDate: z.string().datetime({ offset: true }).nullable().optional(),
  dueDays: z.number().int().min(1).max(3650).nullable().optional()
});
export const ZListLearningPathMembersToolInput = ZPathMembersQuery.extend({ pathId: ZLearningPathIdentifier });
export const ZGetLearningPathMemberToolInput = z.object({
  pathId: ZLearningPathIdentifier,
  profileId: z.string().uuid()
});
export const ZAddLearningPathEnrollmentRuleToolInput = z.object({
  pathId: ZLearningPathIdentifier,
  ...ZAddLearningPathEnrollmentRule.shape
});
export const ZRemoveLearningPathEnrollmentRuleToolInput = z.object({
  pathId: ZLearningPathIdentifier,
  ruleId: z.string().uuid()
});
export const ZSetLearningPathTagsToolInput = ZSetLearningPathTags.extend({ pathId: ZLearningPathIdentifier });
export const ZSetLearningPathInviteLinkRevokedToolInput = ZPublicApiSetLearningPathInviteLinkRevoked.extend({
  pathId: ZLearningPathIdentifier
});

const READ_ONLY: ToolAnnotations = { readOnlyHint: true };
const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false };
const WRITE_IDEMPOTENT: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true };

const ACTS_AS_RULE =
  'The API key creator must be an org admin; a key whose creator is no longer an admin is rejected with 401.';
const ADMIN_ONLY_RULE = 'The API key creator must be an org admin, otherwise 403.';
const LIST_SCOPE_RULE = 'Org admins see every path; tutors see only the paths assigned to them.';

const listOrgLearningPathsShape = ZListOrgLearningPathsToolInput.shape as unknown as ZodRawShapeCompat;
const getLearningPathShape = ZGetLearningPathToolInput.shape as unknown as ZodRawShapeCompat;
const createLearningPathShape = ZCreateLearningPathToolInput.shape as unknown as ZodRawShapeCompat;
const updateLearningPathLandingPageShape =
  ZUpdateLearningPathLandingPageToolInput.shape as unknown as ZodRawShapeCompat;
const reorderLearningPathCoursesShape = ZReorderLearningPathCoursesToolInput.shape as unknown as ZodRawShapeCompat;
const addLearningPathCoursesShape = ZAddLearningPathCoursesToolInput.shape as unknown as ZodRawShapeCompat;
const removeLearningPathCourseShape = ZRemoveLearningPathCourseToolInput.shape as unknown as ZodRawShapeCompat;

/**
 * Registers the learning path tools: list/get (read-only), create and course
 * adds (write), reorder and landing-page updates (write, idempotent), and
 * course removal (destructive). Every description states who the API key
 * creator must be.
 */
export function registerLearningPathTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  const registerJsonTool = (
    name: string,
    description: string,
    shape: ZodRawShapeCompat,
    annotations: ToolAnnotations,
    handler: (args: Record<string, unknown>) => Promise<unknown>
  ) => {
    server.tool(name, description, shape, annotations, async (args) => {
      const result = await handler(args);

      return jsonContent(result);
    });
  };

  registerJsonTool(
    'list_org_learning_paths',
    `List learning paths for the authenticated organization, paged. Use this when the user refers to a path by name and you need to discover the available path IDs first. ${LIST_SCOPE_RULE}`,
    listOrgLearningPathsShape,
    READ_ONLY,
    async (args) => {
      const { page, limit, search } = ZListOrgLearningPathsToolInput.parse(args);

      return apiClient.listOrgLearningPaths({ page, limit, search });
    }
  );

  registerJsonTool(
    'get_learning_path',
    `Inspect a learning path: its metadata, ordered course IDs, and curriculum. Use this to understand unlock prerequisites before modifying the path. ${ACTS_AS_RULE}`,
    getLearningPathShape,
    READ_ONLY,
    async (args) => {
      const { pathId } = ZGetLearningPathToolInput.parse(args);

      return apiClient.getLearningPath(pathId);
    }
  );

  registerJsonTool(
    'create_learning_path',
    `Scaffold a new unpublished learning path with a name and description for curriculum generation workflows. Add courses afterwards with add_learning_path_courses, then publish it from the dashboard. ${ADMIN_ONLY_RULE}`,
    createLearningPathShape,
    WRITE,
    async (args) => {
      const payload = ZCreateLearningPathToolInput.parse(args);

      return apiClient.createLearningPath(payload);
    }
  );

  registerJsonTool(
    'add_learning_path_courses',
    `Sequentially link courses to an existing learning path by course ID. STUDENT members of the path are granted the added courses. ${ACTS_AS_RULE}`,
    addLearningPathCoursesShape,
    WRITE,
    async (args) => {
      const { pathId, ...payload } = ZAddLearningPathCoursesToolInput.parse(args);

      return apiClient.addLearningPathCourses(pathId, payload);
    }
  );

  registerJsonTool(
    'update_learning_path_landing_page',
    `Update the public landing page of a learning path: headline copy, overview, requirements, goals, skills, instructors, reviews, FAQs, pricing, and rating display. ${ACTS_AS_RULE}`,
    updateLearningPathLandingPageShape,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, ...payload } = ZUpdateLearningPathLandingPageToolInput.parse(args);

      return apiClient.updateLearningPathLandingPage(pathId, payload);
    }
  );

  registerJsonTool(
    'reorder_learning_path_courses',
    `Reorder the courses in a learning path by passing the full ordered list of course IDs. Use get_learning_path first to see the current order. ${ACTS_AS_RULE}`,
    reorderLearningPathCoursesShape,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, ...payload } = ZReorderLearningPathCoursesToolInput.parse(args);

      return apiClient.reorderLearningPathCourses(pathId, payload);
    }
  );

  registerJsonTool(
    'remove_learning_path_course',
    `Remove a course from a learning path by course ID. Enrolled members keep their direct course access; only the path link is removed. ${ACTS_AS_RULE}`,
    removeLearningPathCourseShape,
    DESTRUCTIVE,
    async (args) => {
      const { pathId, courseId } = ZRemoveLearningPathCourseToolInput.parse(args);

      return apiClient.removeLearningPathCourse(pathId, courseId);
    }
  );

  registerJsonTool(
    'update_learning_path',
    `Change learning path settings: name, description, cover image and alt text, sequential unlock, self-enrollment, private (hidden from the catalog), pause access, show authors, duration display and override, due-date reminder schedule, and whether the path certificate replaces course certificates. Publishing and price stay in the dashboard. ${ACTS_AS_RULE}`,
    asShape(ZUpdateLearningPathToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, ...payload } = ZUpdateLearningPathToolInput.parse(args);

      return apiClient.updateLearningPath(pathId, payload);
    }
  );

  registerJsonTool(
    'update_learning_path_course',
    `Set what counts as done for one course inside a path (requirement), its due date, or hide it from learners without removing it. Every member is re-synced in the background. Use get_learning_path to see current settings. ${ACTS_AS_RULE}`,
    asShape(ZUpdateLearningPathCourseToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, courseId, ...payload } = ZUpdateLearningPathCourseToolInput.parse(args);
      const parsed = ZUpdateLearningPathCourse.parse(payload);

      return apiClient.updateLearningPathCourse(pathId, courseId, parsed);
    }
  );

  registerJsonTool(
    'list_learning_path_members',
    `List members of a learning path, paged, with how each was enrolled (direct, invite link, self-enrolment or a group) and their next due date. Filter with overdue=true, source, ruleId, status, roleId or search. ${ACTS_AS_RULE}`,
    asShape(ZListLearningPathMembersToolInput),
    READ_ONLY,
    async (args) => {
      const { pathId, ...query } = ZListLearningPathMembersToolInput.parse(args);

      return apiClient.listLearningPathMembers(pathId, query);
    }
  );

  registerJsonTool(
    'get_learning_path_member',
    `Get one member of a learning path with per-course progress, completion, due and unlock dates in path order. ${ACTS_AS_RULE}`,
    asShape(ZGetLearningPathMemberToolInput),
    READ_ONLY,
    async (args) => {
      const { pathId, profileId } = ZGetLearningPathMemberToolInput.parse(args);

      return apiClient.getLearningPathMember(pathId, profileId);
    }
  );

  registerJsonTool(
    'get_learning_path_analytics',
    `Learning path analytics: enrolled, active, completion rate, overdue students, and a per-course funnel with overdue and blocked counts. ${ACTS_AS_RULE}`,
    asShape(ZGetLearningPathToolInput),
    READ_ONLY,
    async (args) => {
      const { pathId } = ZGetLearningPathToolInput.parse(args);

      return apiClient.getLearningPathAnalytics(pathId);
    }
  );

  registerJsonTool(
    'export_learning_path_report',
    `The learning path report: one row per student and course with status, completion date, due date, overdue, blocked on a required exercise, and how the student was enrolled. ${ACTS_AS_RULE}`,
    asShape(ZGetLearningPathToolInput),
    READ_ONLY,
    async (args) => {
      const { pathId } = ZGetLearningPathToolInput.parse(args);

      return apiClient.getLearningPathReport(pathId);
    }
  );

  registerJsonTool(
    'list_learning_path_enrollment_rules',
    `List the groups enrolled in a learning path (cohorts or all learners) with how many members each enrolled and how many would leave if it were removed. ${ACTS_AS_RULE}`,
    asShape(ZGetLearningPathToolInput),
    READ_ONLY,
    async (args) => {
      const { pathId } = ZGetLearningPathToolInput.parse(args);

      return apiClient.listLearningPathEnrollmentRules(pathId);
    }
  );

  registerJsonTool(
    'add_learning_path_enrollment_rule',
    `Enrol a cohort (kind COHORT with cohortId) or every student in the org (kind ALL_LEARNERS) in a learning path. Current members are enrolled in the background and people who join later are added automatically. ${ACTS_AS_RULE} Enrolling all learners needs an org admin.`,
    asShape(ZAddLearningPathEnrollmentRuleToolInput),
    WRITE,
    async (args) => {
      const { pathId, ...payload } = ZAddLearningPathEnrollmentRuleToolInput.parse(args);
      const parsed = ZAddLearningPathEnrollmentRule.parse(payload);

      return apiClient.addLearningPathEnrollmentRule(pathId, parsed);
    }
  );

  registerJsonTool(
    'remove_learning_path_enrollment_rule',
    `Remove a group from a learning path. People with no other way into the path leave it and lose its course access; anyone also enrolled another way keeps it. Ask the user first. ${ACTS_AS_RULE}`,
    asShape(ZRemoveLearningPathEnrollmentRuleToolInput),
    DESTRUCTIVE,
    async (args) => {
      const { pathId, ruleId } = ZRemoveLearningPathEnrollmentRuleToolInput.parse(args);

      return apiClient.removeLearningPathEnrollmentRule(pathId, ruleId);
    }
  );

  registerJsonTool(
    'set_learning_path_tags',
    `Replace a learning path's topics with the given org tag IDs (use list_tags to find them); an empty list clears them. ${ACTS_AS_RULE}`,
    asShape(ZSetLearningPathTagsToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, ...payload } = ZSetLearningPathTagsToolInput.parse(args);

      return apiClient.setLearningPathTags(pathId, payload);
    }
  );

  registerJsonTool(
    'get_learning_path_invite_link',
    `Get the learning path's shareable student join link, or null if none has been created. ${ACTS_AS_RULE}`,
    asShape(ZGetLearningPathToolInput),
    READ_ONLY,
    async (args) => {
      const { pathId } = ZGetLearningPathToolInput.parse(args);

      return apiClient.getLearningPathInviteLink(pathId);
    }
  );

  registerJsonTool(
    'create_learning_path_invite_link',
    `Get the learning path's shareable student join link, creating it on the first call. While it is enabled, anyone with the link can join the path as a student; a disabled link is returned disabled (isRevoked true) until set_learning_path_invite_link_revoked enables it. ${ACTS_AS_RULE}`,
    asShape(ZGetLearningPathToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId } = ZGetLearningPathToolInput.parse(args);

      return apiClient.createLearningPathInviteLink(pathId);
    }
  );

  registerJsonTool(
    'set_learning_path_invite_link_revoked',
    `Disable the learning path's student join link (isRevoked true), or enable it under a new URL (isRevoked false). Enabling a disabled link issues a new URL and the old one stops working; enabling a link that is already active returns it unchanged. ${ACTS_AS_RULE}`,
    asShape(ZSetLearningPathInviteLinkRevokedToolInput),
    DESTRUCTIVE,
    async (args) => {
      const { pathId, ...payload } = ZSetLearningPathInviteLinkRevokedToolInput.parse(args);

      return apiClient.setLearningPathInviteLinkRevoked(pathId, payload);
    }
  );
}

function asShape(schema: { shape: unknown }): ZodRawShapeCompat {
  return schema.shape as unknown as ZodRawShapeCompat;
}

/** Wraps a handler result as an MCP text content block. */
export function jsonContent(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data)
      }
    ]
  };
}

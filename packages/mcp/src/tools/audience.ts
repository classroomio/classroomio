import {
  ZPublicApiAssignAudienceCourses,
  ZPublicApiAudienceBulkStatus,
  ZPublicApiAudienceMemberParam,
  ZPublicApiAudienceQuery,
  ZPublicApiCreateAudience,
  ZPublicApiStudentAnalyticsParam,
  ZPublicApiUpdateAudience
} from '@cio/utils/validation/public-api';
import { AUDIENCE_BULK_IDS_MAX, AUDIENCE_IMPORT_MAX_ROWS } from '@cio/utils/validation/organization';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

const ORG_ADMIN_RULE = 'the API key creator must be an org admin';

const ORG_TEAM_RULE = 'the API key creator must be an org admin or tutor';

export const ZGetStudentAnalyticsToolInput = ZPublicApiStudentAnalyticsParam;
const getStudentAnalyticsShape = ZGetStudentAnalyticsToolInput.shape as unknown as ZodRawShapeCompat;

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false };
const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true };

export const ZListAudienceMembersToolInput = ZPublicApiAudienceQuery;

export const ZAddAudienceMemberToolInput = ZPublicApiCreateAudience;

export const ZAssignAudienceCoursesToolInput = ZPublicApiAssignAudienceCourses;

export const ZGetAudienceMemberToolInput = ZPublicApiAudienceMemberParam;

export const ZUpdateAudienceMemberToolInput = ZPublicApiUpdateAudience.safeExtend({
  memberId: ZPublicApiAudienceMemberParam.shape.memberId
});

export const ZRemoveAudienceMemberToolInput = ZPublicApiAudienceMemberParam;

export const ZSetAudienceStatusToolInput = ZPublicApiAudienceBulkStatus;

const listAudienceMembersShape = ZListAudienceMembersToolInput.shape as unknown as ZodRawShapeCompat;
const addAudienceMemberShape = ZAddAudienceMemberToolInput.shape as unknown as ZodRawShapeCompat;
const assignAudienceCoursesShape = ZAssignAudienceCoursesToolInput.shape as unknown as ZodRawShapeCompat;
const getAudienceMemberShape = ZGetAudienceMemberToolInput.shape as unknown as ZodRawShapeCompat;
const updateAudienceMemberShape = ZUpdateAudienceMemberToolInput.shape as unknown as ZodRawShapeCompat;
const removeAudienceMemberShape = ZRemoveAudienceMemberToolInput.shape as unknown as ZodRawShapeCompat;
const setAudienceStatusShape = ZSetAudienceStatusToolInput.shape as unknown as ZodRawShapeCompat;

export function registerAudienceTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'list_audience_members',
    `List the organization's audience (students), with invite state, enrollment counts and progress; ${ORG_ADMIN_RULE}. Admins and tutors are listed by list_team_members.`,
    listAudienceMembersShape,
    READ_ONLY,
    async (args) => {
      const query = ZListAudienceMembersToolInput.parse(args);
      const result = await apiClient.listAudienceMembers(query);
      return jsonContent(result);
    }
  );

  server.tool(
    'add_audience_member',
    `Invite one student (email) or up to ${AUDIENCE_IMPORT_MAX_ROWS} (emails) to the organization, optionally enrolling them in courses; ${ORG_ADMIN_RULE}.`,
    addAudienceMemberShape,
    WRITE,
    async (args) => {
      const payload = ZAddAudienceMemberToolInput.parse(args);
      const result = await apiClient.addAudienceMember(payload);
      return jsonContent(result);
    }
  );

  server.tool(
    'assign_audience_courses',
    `Enroll joined students (by profileId, memberId or email) in one or more courses or cohorts, skipping those already enrolled; pending members get the access added to their organization invite instead. Returns assigned, alreadyEnrolled, invited and per-learner details; ${ORG_ADMIN_RULE}.`,
    assignAudienceCoursesShape,
    WRITE,
    async (args) => {
      const payload = ZAssignAudienceCoursesToolInput.parse(args);
      const result = await apiClient.assignAudienceCourses(payload);
      return jsonContent(result);
    }
  );

  server.tool(
    'get_audience_member',
    `Get a student by their organization member id (from list_audience_members); ${ORG_ADMIN_RULE}.`,
    getAudienceMemberShape,
    READ_ONLY,
    async (args) => {
      const { memberId } = ZGetAudienceMemberToolInput.parse(args);
      const result = await apiClient.getAudienceMember(memberId);
      return jsonContent(result);
    }
  );

  server.tool(
    'get_student_analytics',
    `Get a student's progress and grades across their courses in the organization, with per-exercise results; ${ORG_TEAM_RULE}. Takes the uuid profileId from list_compliance_students or the students lists, not the numeric memberId.`,
    getStudentAnalyticsShape,
    READ_ONLY,
    async (args) => {
      const { profileId } = ZGetStudentAnalyticsToolInput.parse(args);
      const result = await apiClient.getStudentAnalytics(profileId);
      return jsonContent(result);
    }
  );

  server.tool(
    'update_audience_member',
    `Correct a pending student's email, or set a joined student's name, username, avatar or language (they are emailed what changed); ${ORG_ADMIN_RULE}. To change an admin's or tutor's role, use update_team_member.`,
    updateAudienceMemberShape,
    WRITE,
    async (args) => {
      const { memberId, ...payload } = ZUpdateAudienceMemberToolInput.parse(args);
      const result = await apiClient.updateAudienceMember(memberId, ZPublicApiUpdateAudience.parse(payload));
      return jsonContent(result);
    }
  );

  server.tool(
    'remove_audience_member',
    `Permanently remove a student from the organization, its courses and cohorts, and revoke their pending invites, leaving their account in place; ${ORG_ADMIN_RULE}.`,
    removeAudienceMemberShape,
    DESTRUCTIVE,
    async (args) => {
      const { memberId } = ZRemoveAudienceMemberToolInput.parse(args);
      const result = await apiClient.removeAudienceMember(memberId);
      return jsonContent(result);
    }
  );

  server.tool(
    'set_audience_status',
    `Archive or unarchive up to ${AUDIENCE_BULK_IDS_MAX} students by member id or email, with confirm set to true; ${ORG_ADMIN_RULE}. Archived students lose course and cohort access but keep their progress, and archiving frees their plan seat.`,
    setAudienceStatusShape,
    DESTRUCTIVE,
    async (args) => {
      const payload = ZSetAudienceStatusToolInput.parse(args);
      const result = await apiClient.setAudienceStatus(payload);
      return jsonContent(result);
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

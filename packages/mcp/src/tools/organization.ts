import {
  PUBLIC_API_ORGANIZATION_OVERVIEW_SECTION_NOTES,
  ZPublicApiOrganizationOverviewQuery,
  ZPublicApiTranscriptionHistoryQuery,
  ZPublicApiUpdateEmailNotifications,
  ZPublicApiUpdateOrganization,
  ZPublicApiUpdateOrganizationCustomization,
  ZPublicApiUpdateTranscription
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { withNotes } from './cohort-tool-text';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

const ORG_ADMIN_RULE = 'the API key creator must be an org admin';

const ORG_TEAM_RULE = 'the API key creator must be an org admin or tutor';

export const ZGetOrgOverviewToolInput = ZPublicApiOrganizationOverviewQuery.extend({
  include: withNotes(ZPublicApiOrganizationOverviewQuery.shape.include, PUBLIC_API_ORGANIZATION_OVERVIEW_SECTION_NOTES)
});
const getOrgOverviewShape = ZGetOrgOverviewToolInput.shape as unknown as ZodRawShapeCompat;

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const UPDATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true };

const updateOrganizationShape = ZPublicApiUpdateOrganization.shape as unknown as ZodRawShapeCompat;
const updateCustomizationShape = ZPublicApiUpdateOrganizationCustomization.shape as unknown as ZodRawShapeCompat;
const transcriptionHistoryShape = ZPublicApiTranscriptionHistoryQuery.shape as unknown as ZodRawShapeCompat;
const updateTranscriptionShape = ZPublicApiUpdateTranscription.shape as unknown as ZodRawShapeCompat;
const updateEmailNotificationsShape = ZPublicApiUpdateEmailNotifications.shape as unknown as ZodRawShapeCompat;

export function registerOrganizationTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'get_organization',
    `Get the organization's name, logo, theme, active plan and usage against its plan limits (learners, team members, organizations in the account (field academies), templates, courses, storage in bytes, included transcription minutes used this month; learners, team seats, courses and storage are pooled across the primary organization and the account's other organizations; a null limit is unlimited) and studentLockAt, the date learners lose access when the account has more organizations than its plan allows (null when open); ${ORG_ADMIN_RULE}.`,
    {},
    READ_ONLY,
    async () => jsonContent(await apiClient.getOrganization())
  );

  server.tool(
    'get_org_overview',
    `Get the organization overview (the Dashboard page), with the sections chosen by include; ${ORG_TEAM_RULE}. Sections the key creator may not see are left out and listed in meta.omitted; each section may be up to 10 minutes old (login activity: 24 hours), and meta.generatedAt says when.`,
    getOrgOverviewShape,
    READ_ONLY,
    async (args) => {
      const query = ZGetOrgOverviewToolInput.parse(args);
      return jsonContent(await apiClient.getOrgOverview(query));
    }
  );

  server.tool(
    'update_organization',
    `Update the organization's name, logo or theme; omitted fields keep their values; ${ORG_ADMIN_RULE}. Students and site visitors see the change.`,
    updateOrganizationShape,
    UPDATE,
    async (args) => {
      const payload = ZPublicApiUpdateOrganization.parse(args);
      return jsonContent(await apiClient.updateOrganization(payload));
    }
  );

  server.tool(
    'get_organization_customization',
    `Get the LMS customization students see: Community and Exercises in the dashboard, the dashboard banner, the course News Feed and marks, lesson comments, the login background, and whether free courses show a price. Defaults are filled in; ${ORG_ADMIN_RULE}.`,
    {},
    READ_ONLY,
    async () => jsonContent(await apiClient.getOrganizationCustomization())
  );

  server.tool(
    'update_organization_customization',
    `Update the LMS customization; omitted fields keep their values; ${ORG_ADMIN_RULE}. Images are http(s) URLs, null removes them. Setting a login background needs a paid plan or a self-hosted install. Students see the change.`,
    updateCustomizationShape,
    UPDATE,
    async (args) => {
      const payload = ZPublicApiUpdateOrganizationCustomization.parse(args);
      return jsonContent(await apiClient.updateOrganizationCustomization(payload));
    }
  );

  server.tool(
    'get_email_notifications',
    `Get which notification emails are on: personal is the API key creator's own preferences in this organization, organization is the defaults for everyone (null unless the key creator is an org admin). true means the email is sent; the key creator must be a member of the organization.`,
    {},
    READ_ONLY,
    async () => jsonContent(await apiClient.getEmailNotifications())
  );

  server.tool(
    'update_email_notifications',
    `Turn notification emails on or off; omitted keys keep their values. personal changes only the API key creator's own emails. organization changes the defaults for everyone and needs an org admin: false there stops that email for the whole organization. kbComments covers new comment, reply and @mention emails on Knowledge Base pages.`,
    updateEmailNotificationsShape,
    UPDATE,
    async (args) => {
      const payload = ZPublicApiUpdateEmailNotifications.parse(args);
      return jsonContent(await apiClient.updateEmailNotifications(payload));
    }
  );

  server.tool(
    'get_transcription_settings',
    `Get whether video transcription is on for the organization and the account's transcription minutes: the month's included minutes, bought minutes left, minutes held by running transcriptions and minutes available now (null when unlimited); ${ORG_TEAM_RULE}.`,
    {},
    READ_ONLY,
    async () => jsonContent(await apiClient.getTranscriptionSettings())
  );

  server.tool(
    'get_transcription_history',
    `List a page of the transcriptions and the bought minute packs, newest first: each transcription's video, organization, minutes used and when, and each pack's minutes, amount and refund; ${ORG_ADMIN_RULE}. The primary organization sees the whole account; any other organization sees only its own transcriptions and no packs. Pass page and limit to read older rows; hasMoreUsage and hasMorePurchases say whether another page exists.`,
    transcriptionHistoryShape,
    READ_ONLY,
    async (args) =>
      jsonContent(await apiClient.getTranscriptionHistory(ZPublicApiTranscriptionHistoryQuery.parse(args)))
  );

  server.tool(
    'update_transcription_settings',
    `Turn automatic video transcription on or off for the organization; ${ORG_ADMIN_RULE}. It is off by default. While it is on, every uploaded video is transcribed once its processing finishes and each transcript uses the account's transcription minutes; videos uploaded earlier are not transcribed.`,
    updateTranscriptionShape,
    UPDATE,
    async (args) => {
      const payload = ZPublicApiUpdateTranscription.parse(args);
      return jsonContent(await apiClient.updateTranscriptionSettings(payload));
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

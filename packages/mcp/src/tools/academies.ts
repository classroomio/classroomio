import { ZPublicApiAcademyIdParam, ZPublicApiCreateAcademy } from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

const PRIMARY_RULE =
  "the API key creator must be an admin of the account's primary organization, and the key must belong to that primary organization";

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const CREATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true };

const NO_INPUT = {} as ZodRawShapeCompat;

const asText = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });

export function registerAcademyTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'list_academies',
    `List the organizations of the account (isPrimary marks the primary) and how many the plan allows (each with learnerCount, courseCount, lastActiveAt; limits: used, allowance, learnerCount, learnerAllowance, canCreate, requiresUpgrade, limitReachedAction); ${PRIMARY_RULE}.`,
    NO_INPUT,
    READ_ONLY,
    async () => asText(await apiClient.listAcademies())
  );

  server.tool(
    'create_academy',
    `Create an additional organization with the key creator as its admin; ${PRIMARY_RULE}. Fails with PLAN_UPGRADE_REQUIRED (402) when the plan allows one organization, and ORGANIZATION_LIMIT_REACHED (409) at the limit; the user upgrades or buys an add-on in the dashboard billing page.`,
    ZPublicApiCreateAcademy.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => asText(await apiClient.createAcademy(ZPublicApiCreateAcademy.parse(args)))
  );

  server.tool(
    'delete_academy',
    `Permanently delete an additional organization and everything in it; ${PRIMARY_RULE}. The primary organization cannot be deleted. Fails with ORGANIZATION_HAS_COURSES (409) while the organization still has courses that are not deleted; delete them first. Confirm with the user first.`,
    ZPublicApiAcademyIdParam.shape as unknown as ZodRawShapeCompat,
    DESTRUCTIVE,
    async (args) => asText(await apiClient.deleteAcademy(ZPublicApiAcademyIdParam.parse(args).academyId))
  );
}

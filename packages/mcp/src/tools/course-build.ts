import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

const ORG_ADMIN_RULE = 'the API key creator must be an org admin';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const START: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };

const NO_INPUT = {} as ZodRawShapeCompat;

const asText = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });

export function registerCourseBuildTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'get_course_build_status',
    `Get the latest website course build: its status, sources and planned courses, or null when none has run; ${ORG_ADMIN_RULE}.`,
    NO_INPUT,
    READ_ONLY,
    async () => asText(await apiClient.getCourseBuild())
  );

  server.tool(
    'retry_course_build',
    `Start a new build of the same website when the latest one failed or found nothing to build; ${ORG_ADMIN_RULE}. Refused while one runs, after courses were created, or past the daily cap.`,
    NO_INPUT,
    START,
    async () => asText(await apiClient.retryCourseBuild())
  );
}

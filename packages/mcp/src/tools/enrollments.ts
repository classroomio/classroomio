import { ZPublicApiEnrolledQuery } from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { READ_ONLY, jsonContent } from './tool-text';

export const ZListMyEnrollmentsToolInput = ZPublicApiEnrolledQuery;

const listMyEnrollmentsShape = ZListMyEnrollmentsToolInput.shape as unknown as ZodRawShapeCompat;

export function registerEnrollmentTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'list_my_enrollments',
    "List the API key creator's own unfinished courses and learning paths in this organization, like My Learning. Courses inside a published learning path the creator joined are counted in that path's row. Finished items are not listed, nor are unpublished learning paths and the courses the creator reaches only through them. Returns { data, pagination, counts }.",
    listMyEnrollmentsShape,
    READ_ONLY,
    async (args) => {
      const result = await apiClient.listMyEnrollments(ZListMyEnrollmentsToolInput.parse(args));
      return jsonContent(result);
    }
  );
}

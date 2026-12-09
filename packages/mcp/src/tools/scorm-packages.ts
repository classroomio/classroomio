import {
  ZPublicApiCreateCoursesFromScormPackages,
  ZPublicApiCreateScormPackage,
  ZPublicApiCreateScormPackageVersion,
  ZPublicApiMakeScormPackageVersionCurrent,
  ZPublicApiScormPackageParam,
  ZPublicApiScormPackagesQuery,
  ZPublicApiScormPackageVersionParam
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const CREATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const UPDATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };

const ORG_TEAM_RULE = 'the API key creator must be an org admin or tutor';
const SCORM_PLAN_RULE = 'the plan must include SCORM';

export const ZCreateScormPackageVersionToolInput = ZPublicApiCreateScormPackageVersion.extend(
  ZPublicApiScormPackageParam.shape
);
export const ZSetScormPackageCurrentVersionToolInput = ZPublicApiMakeScormPackageVersionCurrent.extend(
  ZPublicApiScormPackageVersionParam.shape
);

const shape = (schema: { shape: unknown }) => schema.shape as unknown as ZodRawShapeCompat;

export function registerScormPackageTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'list_scorm_packages',
    `Search the organization's library of uploaded SCORM packages; ${ORG_TEAM_RULE}.`,
    shape(ZPublicApiScormPackagesQuery),
    READ_ONLY,
    async (args) => {
      return jsonContent(await apiClient.listScormPackages(ZPublicApiScormPackagesQuery.parse(args)));
    }
  );

  server.tool(
    'get_scorm_package',
    `Get a package with its version history, the current version's modules and the activities using it; poll it after process_scorm_package_version until the version is ready; ${ORG_TEAM_RULE}.`,
    shape(ZPublicApiScormPackageParam),
    READ_ONLY,
    async (args) => {
      const { assetId } = ZPublicApiScormPackageParam.parse(args);
      return jsonContent(await apiClient.getScormPackage(assetId));
    }
  );

  server.tool(
    'get_scorm_package_download_url',
    `Get a short-lived link to the current version's ZIP; ${ORG_TEAM_RULE}.`,
    shape(ZPublicApiScormPackageParam),
    READ_ONLY,
    async (args) => {
      const { assetId } = ZPublicApiScormPackageParam.parse(args);
      return jsonContent(await apiClient.getScormPackageDownloadUrl(assetId));
    }
  );

  server.tool(
    'create_scorm_package_upload',
    `Reserve a library package and get a URL to PUT its ZIP to with Content-Type application/zip; then call process_scorm_package_version. The local server's upload_scorm_package does all three steps from a file path; ${ORG_TEAM_RULE}, and ${SCORM_PLAN_RULE}.`,
    shape(ZPublicApiCreateScormPackage),
    CREATE,
    async (args) => {
      return jsonContent(await apiClient.createScormPackageUpload(ZPublicApiCreateScormPackage.parse(args)));
    }
  );

  server.tool(
    'create_scorm_package_version',
    `Start a new version of a package and get a URL to PUT its ZIP to; then call process_scorm_package_version and make it current with set_scorm_package_current_version; ${ORG_TEAM_RULE}, and ${SCORM_PLAN_RULE}.`,
    shape(ZCreateScormPackageVersionToolInput),
    CREATE,
    async (args) => {
      const { assetId, ...payload } = ZCreateScormPackageVersionToolInput.parse(args);
      return jsonContent(await apiClient.createScormPackageVersion(assetId, payload));
    }
  );

  server.tool(
    'process_scorm_package_version',
    `Validate and extract an uploaded ZIP in the background; poll get_scorm_package until the version status is ready or failed; ${ORG_TEAM_RULE}, and ${SCORM_PLAN_RULE}.`,
    shape(ZPublicApiScormPackageVersionParam),
    UPDATE,
    async (args) => {
      const { assetId, versionId } = ZPublicApiScormPackageVersionParam.parse(args);
      return jsonContent(await apiClient.processScormPackageVersion(assetId, versionId));
    }
  );

  server.tool(
    'set_scorm_package_current_version',
    `Make a ready version the current one, which also restores an older version; set closeOpenAttempts to restart open attempts on it so students move to the latest version; ${ORG_TEAM_RULE}, and ${SCORM_PLAN_RULE}. Ask the user before closing attempts.`,
    shape(ZSetScormPackageCurrentVersionToolInput),
    UPDATE,
    async (args) => {
      const { assetId, versionId, ...payload } = ZSetScormPackageCurrentVersionToolInput.parse(args);
      return jsonContent(await apiClient.setScormPackageCurrentVersion(assetId, versionId, payload));
    }
  );

  server.tool(
    'create_courses_from_scorm_packages',
    `Create one unpublished single-activity course per package, each with its package attached; the API key creator must be an org admin, and ${SCORM_PLAN_RULE}.`,
    shape(ZPublicApiCreateCoursesFromScormPackages),
    CREATE,
    async (args) => {
      return jsonContent(
        await apiClient.createCoursesFromScormPackages(ZPublicApiCreateCoursesFromScormPackages.parse(args))
      );
    }
  );
}

function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
}

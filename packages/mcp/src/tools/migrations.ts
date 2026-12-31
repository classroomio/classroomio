import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';

import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

import {
  ZPublicApiAddMigrationStudents,
  ZPublicApiCreateMigration,
  ZPublicApiCreateMigrationUpload,
  ZPublicApiLaunchMigration,
  ZPublicApiMigrationMappingsQuery,
  ZPublicApiMigrationParam
} from '@cio/utils/validation/public-api';
import * as z from 'zod';

import type { ClassroomIoApiClient } from '../api-client';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const CREATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const UPDATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };

const shape = (schema: { shape: unknown }) => schema.shape as unknown as ZodRawShapeCompat;
const ZGetCourseMigrationToolInput = ZPublicApiMigrationParam.extend(ZPublicApiMigrationMappingsQuery.shape);

export const ZUploadMigrationFileToolInput = z.object({
  filePath: z.string().min(1).describe('Absolute local path to a .json, .mbz or .imscc migration file.')
});

export function registerMigrationTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'start_course_migration',
    'Analyze or start an inline migration; caller must be an org admin on a public-API-eligible plan. Set dryRun to inspect; confirm before launch.',
    shape(ZPublicApiCreateMigration),
    CREATE,
    async (args) => jsonContent(await apiClient.createMigration(ZPublicApiCreateMigration.parse(args)))
  );

  server.tool(
    'get_course_migration',
    'Get migration status, plan, report and source mappings; caller must be an org admin on a public-API-eligible plan. Poll until terminal.',
    shape(ZGetCourseMigrationToolInput),
    READ_ONLY,
    async (args) => {
      const { migrationId, ...query } = ZGetCourseMigrationToolInput.parse(args);
      const migration = await apiClient.getMigration(migrationId);
      const mappings = await apiClient.listMigrationMappings(migrationId, query);

      return jsonContent({ migration, mappings });
    }
  );

  server.tool(
    'start_analyzed_migration',
    'Start an analyzed upload; caller must be an org admin on a public-API-eligible plan. Courses stay unpublished and students staged.',
    shape(ZPublicApiMigrationParam),
    UPDATE,
    async (args) =>
      jsonContent(await apiClient.startAnalyzedMigration(ZPublicApiMigrationParam.parse(args).migrationId))
  );

  const ZAddMigrationStudentsToolInput = ZPublicApiMigrationParam.extend(ZPublicApiAddMigrationStudents.shape);
  server.tool(
    'add_migration_students',
    'Stage students for an analyzed migration; caller must be an org admin on a public-API-eligible plan. Use course sourceIds from its plan.',
    shape(ZAddMigrationStudentsToolInput),
    UPDATE,
    async (args) => {
      const { migrationId, ...payload } = ZAddMigrationStudentsToolInput.parse(args);

      return jsonContent(
        await apiClient.addMigrationStudents(migrationId, ZPublicApiAddMigrationStudents.parse(payload))
      );
    }
  );

  server.tool(
    'launch_course_migration',
    'Publish selected courses and enroll staged students; caller must be an org admin on a public-API-eligible plan. Confirm email, webhook and seat effects.',
    shape(ZPublicApiMigrationParam.extend(ZPublicApiLaunchMigration.shape)),
    UPDATE,
    async (args) => {
      const { migrationId, ...payload } = ZPublicApiMigrationParam.extend(ZPublicApiLaunchMigration.shape).parse(args);

      return jsonContent(await apiClient.launchMigration(migrationId, ZPublicApiLaunchMigration.parse(payload)));
    }
  );
}

export function registerMigrationUploadTool(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'upload_migration_file',
    'Upload local .json, .mbz or .imscc for analysis; caller must be an org admin on a public-API-eligible plan. Local stdio MCP only.',
    ZUploadMigrationFileToolInput.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => {
      const { filePath } = ZUploadMigrationFileToolInput.parse(args);
      const extension = extname(filePath).toLowerCase();
      if (!['.json', '.mbz', '.imscc'].includes(extension)) {
        throw new Error('Unsupported migration extension. Use a .json, .mbz or .imscc file.');
      }

      const fileName = filePath.split(/[\\/]/).pop() ?? filePath;
      const fileSize = (await stat(filePath)).size;
      const reservation = await apiClient.createMigrationUpload({ fileName, fileSize });

      await apiClient.putToPresignedUrl(
        reservation.uploadUrl,
        createReadStream(filePath),
        'application/octet-stream',
        fileSize
      );

      const migration = await apiClient.createMigration({
        uploadIds: [reservation.uploadId],
        dryRun: false
      });

      return jsonContent({
        migrationId: migration.migrationId,
        status: migration.status,
        uploadId: reservation.uploadId
      });
    }
  );
}

function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
}

import axios from 'axios';

import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import type {
  AddMigrationStudentsRequest,
  CancelMigrationRequest,
  CreateMigrationRequest,
  CreateMigrationUploadRequest,
  LaunchMigrationRequest,
  MigrationStudentInput,
  StartMigrationRequest,
  GetMigrationRequest
} from '../utils/types';

export class MigrationApi extends BaseApiWithErrors {
  async createUpload(file: File) {
    const result = await this.execute<CreateMigrationUploadRequest>({
      requestFn: () =>
        classroomio.organization.migrations.uploads.$post({
          json: { fileName: file.name, fileSize: file.size }
        }),
      logContext: 'creating a migration upload'
    });

    return result?.data;
  }

  async uploadFile(uploadUrl: string, file: File, onProgress: (progress: number) => void, signal?: AbortSignal) {
    await axios.put(uploadUrl, file, {
      headers: { 'Content-Type': 'application/octet-stream' },
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      signal,
      onUploadProgress: (event) => {
        const progress = Math.round((event.loaded * 100) / (event.total || file.size || 1));
        onProgress(Math.min(progress, 99));
      }
    });
  }

  async createMigration(uploadId: string) {
    const result = await this.execute<CreateMigrationRequest>({
      requestFn: () =>
        classroomio.organization.migrations.$post({
          json: { uploadIds: [uploadId], dryRun: false }
        }),
      logContext: 'starting migration analysis'
    });

    return result?.data;
  }

  async getMigration(migrationId: string, signal?: AbortSignal) {
    const result = await this.execute<GetMigrationRequest>({
      requestFn: () =>
        classroomio.organization.migrations[':migrationId'].$get({ param: { migrationId } }, { init: { signal } }),
      logContext: 'getting migration status'
    });

    return result?.data;
  }

  async addStudents(migrationId: string, students: MigrationStudentInput[]) {
    const result = await this.execute<AddMigrationStudentsRequest>({
      requestFn: () =>
        classroomio.organization.migrations[':migrationId'].students.$post({
          param: { migrationId },
          json: { students }
        }),
      logContext: 'adding migration students'
    });

    return result?.data;
  }

  async startMigration(migrationId: string) {
    const result = await this.execute<StartMigrationRequest>({
      requestFn: () =>
        classroomio.organization.migrations[':migrationId'].start.$post({
          param: { migrationId }
        }),
      logContext: 'starting migration'
    });

    return result?.data;
  }

  async cancelMigration(migrationId: string) {
    const result = await this.execute<CancelMigrationRequest>({
      requestFn: () =>
        classroomio.organization.migrations[':migrationId'].cancel.$post({
          param: { migrationId }
        }),
      logContext: 'cancelling migration'
    });

    return result?.data;
  }

  async launchMigration(
    migrationId: string,
    payload: { courseSourceIds: string[]; publish: boolean; sendEmail: boolean; sendWebhooks: boolean }
  ) {
    const result = await this.execute<LaunchMigrationRequest>({
      requestFn: () =>
        classroomio.organization.migrations[':migrationId'].launch.$post({
          param: { migrationId },
          json: payload
        }),
      logContext: 'launching migration'
    });

    return result?.data;
  }
}

export const migrationApi = new MigrationApi();

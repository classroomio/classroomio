import * as schema from '@db/schema';

import { and, asc, eq, inArray, isNull } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TMigrationUpload, TNewMigrationUpload } from '@db/types';
import { ErrorCodes } from '@cio/utils/constants';

import { OperationalQueryError } from '../query-errors';
import { logMigrationQueryFailure } from './migration-run';

export type TMigrationUploadPatch = Partial<
  Pick<TNewMigrationUpload, 'status' | 'format' | 'storageKey' | 'sha256' | 'sourceSystem' | 'courseCount' | 'error'>
>;

export async function createMigrationUpload(
  values: Pick<TNewMigrationUpload, 'id' | 'organizationId' | 'fileName' | 'byteSize'>,
  dbClient: DbOrTxClient = db
): Promise<TMigrationUpload> {
  try {
    const [upload] = await dbClient.insert(schema.migrationUpload).values(values).returning();
    if (!upload) throw new Error('No row returned');

    return upload;
  } catch (error) {
    logMigrationQueryFailure('createMigrationUpload', error);
    throw new Error('Failed to reserve migration upload');
  }
}

/** The organization's uploads among `ids`; ids of other organizations are left out. */
export async function getMigrationUploads(
  organizationId: string,
  ids: string[],
  dbClient: DbOrTxClient = db
): Promise<TMigrationUpload[]> {
  try {
    return await dbClient
      .select()
      .from(schema.migrationUpload)
      .where(and(eq(schema.migrationUpload.organizationId, organizationId), inArray(schema.migrationUpload.id, ids)));
  } catch (error) {
    logMigrationQueryFailure('getMigrationUploads', error);
    throw new Error('Failed to get migration uploads');
  }
}

/** A run's files in upload order. */
export async function listMigrationRunUploads(
  organizationId: string,
  runId: string,
  dbClient: DbOrTxClient = db
): Promise<TMigrationUpload[]> {
  try {
    return await dbClient
      .select()
      .from(schema.migrationUpload)
      .where(and(eq(schema.migrationUpload.organizationId, organizationId), eq(schema.migrationUpload.runId, runId)))
      .orderBy(asc(schema.migrationUpload.position));
  } catch (error) {
    logMigrationQueryFailure('listMigrationRunUploads', error);
    throw new Error('Failed to list migration uploads');
  }
}

/** Gives reserved uploads to a run, in order. Throws 409 if any of them is already claimed by another run. */
export async function claimMigrationUploads(
  organizationId: string,
  runId: string,
  ids: string[],
  dbClient: DbOrTxClient = db
): Promise<void> {
  for (const [position, id] of ids.entries()) {
    const [claimed] = await dbClient
      .update(schema.migrationUpload)
      .set({ runId, position, status: 'PENDING', updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.migrationUpload.organizationId, organizationId),
          eq(schema.migrationUpload.id, id),
          isNull(schema.migrationUpload.runId)
        )
      )
      .returning({ id: schema.migrationUpload.id });
    if (!claimed) {
      throw new OperationalQueryError(
        'A file was already used by another migration; upload it again',
        ErrorCodes.CONFLICT,
        409,
        'uploadIds'
      );
    }
  }
}

export async function updateMigrationUpload(
  organizationId: string,
  id: string,
  patch: TMigrationUploadPatch,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.migrationUpload)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.migrationUpload.organizationId, organizationId), eq(schema.migrationUpload.id, id)));
  } catch (error) {
    logMigrationQueryFailure('updateMigrationUpload', error);
    throw new Error('Failed to update migration upload');
  }
}

import * as schema from '@db/schema';

import { and, asc, eq, inArray, lt, notInArray, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TIntegrityDocument, TNewIntegrityDocument } from '@db/types';

export type TIntegrityDocumentInput = Pick<
  TNewIntegrityDocument,
  'orgId' | 'submissionId' | 'questionId' | 'sourceKind' | 'text' | 'wordCount' | 'contentHash' | 'indexed' | 'language'
>;

/**
 * Inserts the document for one answer of a submission, or replaces its text when it already exists, so a
 * recheck keeps the same document id.
 */
export async function upsertIntegrityDocument(
  input: TIntegrityDocumentInput,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityDocument> {
  try {
    const now = new Date().toISOString();
    const [row] = await dbClient
      .insert(schema.integrityDocument)
      .values({ ...input, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: [
          schema.integrityDocument.submissionId,
          schema.integrityDocument.questionId,
          schema.integrityDocument.sourceKind
        ],
        set: {
          text: input.text,
          wordCount: input.wordCount,
          contentHash: input.contentHash,
          indexed: input.indexed,
          language: input.language ?? null,
          updatedAt: now
        }
      })
      .returning();

    return row;
  } catch (error) {
    console.error('upsertIntegrityDocument error:', error);
    throw new Error('Failed to save integrity document');
  }
}

/**
 * Deletes the submission's documents other than `keepIds` and returns the ids it removed.
 */
export async function deleteIntegrityDocumentsExcept(
  submissionId: string,
  keepIds: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  try {
    const conditions = [eq(schema.integrityDocument.submissionId, submissionId)];
    if (keepIds.length > 0) conditions.push(notInArray(schema.integrityDocument.id, keepIds));

    const rows = await dbClient
      .delete(schema.integrityDocument)
      .where(and(...conditions))
      .returning({ id: schema.integrityDocument.id });

    return rows.map((row) => row.id);
  } catch (error) {
    console.error('deleteIntegrityDocumentsExcept error:', error);
    throw new Error('Failed to delete integrity documents');
  }
}

export async function listIntegrityDocumentsBySubmission(
  submissionId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityDocument[]> {
  try {
    return await dbClient
      .select()
      .from(schema.integrityDocument)
      .where(eq(schema.integrityDocument.submissionId, submissionId))
      .orderBy(schema.integrityDocument.questionId);
  } catch (error) {
    console.error('listIntegrityDocumentsBySubmission error:', error);
    throw new Error('Failed to list integrity documents');
  }
}

export type TIntegritySourceDocument = {
  id: string;
  text: string;
  wordCount: number;
  questionId: number;
  submissionId: string;
  submittedAt: string | null;
  courseId: string | null;
  courseTitle: string | null;
  exerciseId: string;
  exerciseTitle: string;
  studentProfileId: string | null;
  studentName: string | null;
};

/**
 * Loads documents of one organization with the submission, course, exercise and student they belong to.
 * Ids from another organization are never returned.
 */
export async function getIntegritySourceDocuments(
  orgId: string,
  documentIds: string[],
  dbClient: DbOrTxClient = db
): Promise<TIntegritySourceDocument[]> {
  if (documentIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        id: schema.integrityDocument.id,
        text: schema.integrityDocument.text,
        wordCount: schema.integrityDocument.wordCount,
        questionId: schema.integrityDocument.questionId,
        submissionId: schema.submission.id,
        submittedAt: schema.submission.createdAt,
        courseId: schema.submission.courseId,
        courseTitle: schema.course.title,
        exerciseId: schema.exercise.id,
        exerciseTitle: schema.exercise.title,
        studentProfileId: schema.profile.id,
        studentName: schema.profile.fullname
      })
      .from(schema.integrityDocument)
      .innerJoin(schema.submission, eq(schema.submission.id, schema.integrityDocument.submissionId))
      .innerJoin(schema.exercise, eq(schema.exercise.id, schema.submission.exerciseId))
      .leftJoin(schema.course, eq(schema.course.id, schema.submission.courseId))
      .leftJoin(schema.groupmember, eq(schema.groupmember.id, schema.submission.submittedBy))
      .leftJoin(schema.profile, eq(schema.profile.id, schema.groupmember.profileId))
      .where(and(eq(schema.integrityDocument.orgId, orgId), inArray(schema.integrityDocument.id, documentIds)));
  } catch (error) {
    console.error('getIntegritySourceDocuments error:', error);
    throw new Error('Failed to load integrity source documents');
  }
}

export async function filterIntegrityDocumentIdsInOrg(
  orgId: string,
  documentIds: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (documentIds.length === 0) return [];

  try {
    const rows = await dbClient
      .select({ id: schema.integrityDocument.id })
      .from(schema.integrityDocument)
      .where(and(eq(schema.integrityDocument.orgId, orgId), inArray(schema.integrityDocument.id, documentIds)));

    return rows.map((row) => row.id);
  } catch (error) {
    console.error('filterIntegrityDocumentIdsInOrg error:', error);
    throw new Error('Failed to filter integrity documents');
  }
}

/**
 * Documents older than their organization's retention period (36 months when the organization has no
 * settings row).
 */
export async function listExpiredIntegrityDocuments(
  limit: number,
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string; orgId: string }>> {
  try {
    return await dbClient
      .select({ id: schema.integrityDocument.id, orgId: schema.integrityDocument.orgId })
      .from(schema.integrityDocument)
      .leftJoin(schema.integrityOrgSettings, eq(schema.integrityOrgSettings.orgId, schema.integrityDocument.orgId))
      .where(
        lt(
          schema.integrityDocument.createdAt,
          sql`now() - make_interval(months => coalesce(${schema.integrityOrgSettings.retentionMonths}, 36))`
        )
      )
      .limit(limit);
  } catch (error) {
    console.error('listExpiredIntegrityDocuments error:', error);
    throw new Error('Failed to list expired integrity documents');
  }
}

export async function deleteIntegrityDocuments(
  orgId: string,
  documentIds: string[],
  dbClient: DbOrTxClient = db
): Promise<number> {
  if (documentIds.length === 0) return 0;

  try {
    const rows = await dbClient
      .delete(schema.integrityDocument)
      .where(and(eq(schema.integrityDocument.orgId, orgId), inArray(schema.integrityDocument.id, documentIds)))
      .returning({ id: schema.integrityDocument.id });

    return rows.length;
  } catch (error) {
    console.error('deleteIntegrityDocuments error:', error);
    throw new Error('Failed to delete integrity documents');
  }
}

/**
 * Documents deleted here whose engine copies still need removing, oldest first. A database trigger records
 * every deleted document, whatever deleted it (a submission, exercise, question or course delete, retention).
 */
export async function listPendingIntegrityEngineRemovals(
  limit: number,
  dbClient: DbOrTxClient = db
): Promise<Array<{ documentId: string; orgId: string }>> {
  try {
    return await dbClient
      .select({ documentId: schema.integrityEngineRemoval.documentId, orgId: schema.integrityEngineRemoval.orgId })
      .from(schema.integrityEngineRemoval)
      .orderBy(asc(schema.integrityEngineRemoval.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('listPendingIntegrityEngineRemovals error:', error);
    throw new Error('Failed to list pending integrity engine removals');
  }
}

export async function clearIntegrityEngineRemovals(documentIds: string[], dbClient: DbOrTxClient = db): Promise<void> {
  if (documentIds.length === 0) return;

  try {
    await dbClient
      .delete(schema.integrityEngineRemoval)
      .where(inArray(schema.integrityEngineRemoval.documentId, documentIds));
  } catch (error) {
    console.error('clearIntegrityEngineRemovals error:', error);
    throw new Error('Failed to clear integrity engine removals');
  }
}

export type TIntegrityExerciseDocumentRef = {
  submissionId: string;
  documentId: string;
};

/**
 * The integrity documents of every submission of an exercise inside one organization.
 */
export async function listIntegrityDocumentRefsForExercise(
  orgId: string,
  exerciseId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityExerciseDocumentRef[]> {
  try {
    return await dbClient
      .select({ submissionId: schema.integrityDocument.submissionId, documentId: schema.integrityDocument.id })
      .from(schema.integrityDocument)
      .innerJoin(schema.submission, eq(schema.submission.id, schema.integrityDocument.submissionId))
      .where(and(eq(schema.integrityDocument.orgId, orgId), eq(schema.submission.exerciseId, exerciseId)))
      .orderBy(asc(schema.integrityDocument.submissionId), asc(schema.integrityDocument.questionId));
  } catch (error) {
    console.error('listIntegrityDocumentRefsForExercise error:', error);
    throw new Error('Failed to list integrity documents for exercise');
  }
}

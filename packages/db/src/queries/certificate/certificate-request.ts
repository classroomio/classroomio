import * as schema from '@db/schema';
import type { TCourseCertificateRequest } from '@db/types';
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

export type TCertificateRequestReason = 'PLAN' | 'DISABLED';

export interface TCourseCertificateRequestListItem {
  id: string;
  profileId: string;
  fullname: string | null;
  email: string | null;
  reason: string;
  requestedAt: string;
}

/**
 * Records a student's request for a course certificate. Returns the new row, or null when the student already asked
 * for this course: a student requests once per course.
 */
export async function createCourseCertificateRequest(
  values: { courseId: string; profileId: string; reason: TCertificateRequestReason },
  dbClient: DbOrTxClient = db
): Promise<TCourseCertificateRequest | null> {
  try {
    const [row] = await dbClient
      .insert(schema.courseCertificateRequest)
      .values(values)
      .onConflictDoNothing({
        target: [schema.courseCertificateRequest.courseId, schema.courseCertificateRequest.profileId]
      })
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('createCourseCertificateRequest error:', error);
    throw new Error('Failed to create course certificate request');
  }
}

export async function getCourseCertificateRequest(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TCourseCertificateRequest | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.courseCertificateRequest)
      .where(
        and(
          eq(schema.courseCertificateRequest.courseId, courseId),
          eq(schema.courseCertificateRequest.profileId, profileId)
        )
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCourseCertificateRequest error:', error);
    throw new Error('Failed to get course certificate request');
  }
}

/** Marks a request's admin emails as queued, so they are not queued again. */
export async function markCourseCertificateRequestNotified(
  requestId: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.courseCertificateRequest)
      .set({ notifiedAt: sql`now()` })
      .where(
        and(eq(schema.courseCertificateRequest.id, requestId), isNull(schema.courseCertificateRequest.notifiedAt))
      );
  } catch (error) {
    console.error('markCourseCertificateRequestNotified error:', error);
    throw new Error('Failed to mark course certificate request notified');
  }
}

/** The students who asked for a course's certificate, newest first. */
export async function listCourseCertificateRequests(
  courseId: string,
  options: { page: number; limit: number },
  dbClient: DbOrTxClient = db
): Promise<{ items: TCourseCertificateRequestListItem[]; total: number }> {
  try {
    const offset = (options.page - 1) * options.limit;
    const items = await dbClient
      .select({
        id: schema.courseCertificateRequest.id,
        profileId: schema.courseCertificateRequest.profileId,
        fullname: schema.profile.fullname,
        email: schema.profile.email,
        reason: schema.courseCertificateRequest.reason,
        requestedAt: schema.courseCertificateRequest.requestedAt
      })
      .from(schema.courseCertificateRequest)
      .leftJoin(schema.profile, eq(schema.profile.id, schema.courseCertificateRequest.profileId))
      .where(eq(schema.courseCertificateRequest.courseId, courseId))
      .orderBy(desc(schema.courseCertificateRequest.requestedAt), desc(schema.courseCertificateRequest.id))
      .limit(options.limit)
      .offset(offset);
    const [totalRow] = await dbClient
      .select({ total: count() })
      .from(schema.courseCertificateRequest)
      .where(eq(schema.courseCertificateRequest.courseId, courseId));

    return { items, total: totalRow?.total ?? 0 };
  } catch (error) {
    console.error('listCourseCertificateRequests error:', error);
    throw new Error('Failed to list course certificate requests');
  }
}

import { randomBytes } from 'node:crypto';
import { and, count, desc, eq, ilike, isNotNull, isNull, or } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import { getPostgresError } from '@cio/utils/errors';

import * as schema from '../../schema';
import { toContainsPattern } from '@db/utils/like-pattern';
import type {
  TLearningPathCertificateIssue,
  TLearningPathCertificateIssueEvent,
  TNewLearningPathCertificateIssue,
  TNewLearningPathCertificateIssueEvent
} from '../../types';
import { computeCertificateExpiresAt } from '@cio/utils/certificate/certificate-expiry';
import { generateVerifyCode } from '@cio/utils/certificate/verify-code';
import { verifyCodeExists } from '../certificate/certificate';
import {
  CERTIFICATE_ISSUED_SEQ_LENGTH,
  CERTIFICATE_SEQ_PLACEHOLDER,
  ensureCertificateIdFormat,
  formatCertificateId
} from '@cio/utils/functions';

/**
 * Issues a learning path completion certificate idempotently.
 * Every certificate gets a printed ID and a verify code; the verify code is the lookup key of the public verify
 * route and shares one namespace with course certificates. Retries with fresh values on a collision.
 */
export async function issueLearningPathCertificate(
  data: {
    learningPathId: string;
    learningPathMemberId: string;
    profileId: string;
    idFormat?: string;
    expiresAfterMonths?: number | null;
    fileUrl?: string | null;
  },
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCertificateIssue> {
  try {
    const issuedAtDate = new Date();
    const nowIso = issuedAtDate.toISOString();
    const hasSeqPlaceholder = ensureCertificateIdFormat(data.idFormat).includes(CERTIFICATE_SEQ_PLACEHOLDER);
    const MAX_CERTIFICATE_ID_ATTEMPTS = 5;

    for (let attempt = 0; attempt < MAX_CERTIFICATE_ID_ATTEMPTS; attempt++) {
      const sequence = randomBytes(CERTIFICATE_ISSUED_SEQ_LENGTH / 2)
        .toString('hex')
        .toUpperCase();
      const rendered = formatCertificateId(data.idFormat, sequence, issuedAtDate, CERTIFICATE_ISSUED_SEQ_LENGTH);

      const certificateId = hasSeqPlaceholder ? rendered : `${rendered}-${sequence}`;
      const verifyCode = generateVerifyCode();

      if (await verifyCodeExists(verifyCode, dbClient)) continue;

      const payload: TNewLearningPathCertificateIssue = {
        learningPathId: data.learningPathId,
        learningPathMemberId: data.learningPathMemberId,
        profileId: data.profileId,
        certificateId,
        verifyCode,
        issuedAt: nowIso,
        expiresAt: computeCertificateExpiresAt(nowIso, data.expiresAfterMonths),
        status: 'valid',
        fileUrl: data.fileUrl ?? null
      };

      try {
        const [created] = await dbClient
          .insert(schema.learningPathCertificateIssue)
          .values(payload)
          .onConflictDoNothing({
            target: [schema.learningPathCertificateIssue.learningPathMemberId]
          })
          .returning();

        if (created) {
          return created;
        }
      } catch (error) {
        const postgresError = getPostgresError(error);

        if (postgresError?.code === '23505' && attempt + 1 < MAX_CERTIFICATE_ID_ATTEMPTS) {
          continue;
        }

        throw error;
      }

      break;
    }

    const [existing] = await dbClient
      .select()
      .from(schema.learningPathCertificateIssue)
      .where(eq(schema.learningPathCertificateIssue.learningPathMemberId, data.learningPathMemberId))
      .limit(1);

    if (!existing) {
      throw new Error('Failed to issue learning path certificate');
    }

    return existing;
  } catch (error) {
    console.error('issueLearningPathCertificate error:', error);
    throw new Error(
      `Failed to issue learning path certificate: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Retrieves a certificate issue by member UUID.
 */
export async function getLearningPathCertificate(
  learningPathMemberId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCertificateIssue | null> {
  try {
    const [cert] = await dbClient
      .select()
      .from(schema.learningPathCertificateIssue)
      .where(eq(schema.learningPathCertificateIssue.learningPathMemberId, learningPathMemberId))
      .limit(1);

    return cert || null;
  } catch (error) {
    console.error('getLearningPathCertificate error:', error);
    throw new Error(
      `Failed to get certificate for member "${learningPathMemberId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Retrieves a certificate issue by its printed verify code (8 characters, no separator).
 */
export async function getLearningPathCertificateByVerifyCode(
  verifyCode: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCertificateIssue | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.learningPathCertificateIssue)
      .where(eq(schema.learningPathCertificateIssue.verifyCode, verifyCode))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getLearningPathCertificateByVerifyCode error:', error);
    throw new Error(
      `Failed to get learning path certificate by verify code: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Counts the total valid certificates issued for a given learning path.
 */
export async function countIssuedCertificates(learningPathId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [result] = await dbClient
      .select({ total: count() })
      .from(schema.learningPathCertificateIssue)
      .where(
        and(
          eq(schema.learningPathCertificateIssue.learningPathId, learningPathId),
          eq(schema.learningPathCertificateIssue.status, 'valid')
        )
      );

    return result?.total ?? 0;
  } catch (error) {
    console.error('countIssuedCertificates error:', error);
    throw new Error(
      `Failed to count issued certificates for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TLearningPathCertificateListItem {
  id: string;
  memberId: string;
  profileId: string;
  fullname: string | null;
  email: string | null;
  certificateId: string;
  verifyCode: string | null;
  issuedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  status: TLearningPathCertificateIssue['status'];
}

/**
 * Pages the certificates issued for a path, newest first, with the recipient's name and email.
 * `search` matches name or email.
 */
export async function listLearningPathCertificateIssues(
  learningPathId: string,
  options: { page: number; limit: number; search?: string },
  dbClient: DbOrTxClient = db
): Promise<{ items: TLearningPathCertificateListItem[]; total: number }> {
  try {
    const searchPattern = options.search ? toContainsPattern(options.search) : '';
    const whereClause = and(
      eq(schema.learningPathCertificateIssue.learningPathId, learningPathId),
      options.search
        ? or(ilike(schema.profile.fullname, searchPattern), ilike(schema.profile.email, searchPattern))
        : undefined
    );

    const [totalRows, rows] = await Promise.all([
      dbClient
        .select({ total: count() })
        .from(schema.learningPathCertificateIssue)
        .leftJoin(schema.profile, eq(schema.learningPathCertificateIssue.profileId, schema.profile.id))
        .where(whereClause),
      dbClient
        .select({
          id: schema.learningPathCertificateIssue.id,
          memberId: schema.learningPathCertificateIssue.learningPathMemberId,
          profileId: schema.learningPathCertificateIssue.profileId,
          fullname: schema.profile.fullname,
          email: schema.profile.email,
          certificateId: schema.learningPathCertificateIssue.certificateId,
          verifyCode: schema.learningPathCertificateIssue.verifyCode,
          issuedAt: schema.learningPathCertificateIssue.issuedAt,
          expiresAt: schema.learningPathCertificateIssue.expiresAt,
          revokedAt: schema.learningPathCertificateIssue.revokedAt,
          status: schema.learningPathCertificateIssue.status
        })
        .from(schema.learningPathCertificateIssue)
        .leftJoin(schema.profile, eq(schema.learningPathCertificateIssue.profileId, schema.profile.id))
        .where(whereClause)
        .orderBy(desc(schema.learningPathCertificateIssue.issuedAt), desc(schema.learningPathCertificateIssue.id))
        .limit(options.limit)
        .offset((options.page - 1) * options.limit)
    ]);

    return {
      items: rows.map((row) => ({ ...row, fullname: row.fullname ?? null, email: row.email ?? null })),
      total: Number(totalRows[0]?.total ?? 0)
    };
  } catch (error) {
    console.error('listLearningPathCertificateIssues error:', error);
    throw new Error(
      `Failed to list certificates for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Retrieves a certificate issue by its row id.
 */
export async function getLearningPathCertificateById(
  certificateId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCertificateIssue | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.learningPathCertificateIssue)
      .where(eq(schema.learningPathCertificateIssue.id, certificateId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getLearningPathCertificateById error:', error);
    throw new Error(
      `Failed to get learning path certificate "${certificateId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Revokes a certificate that is not revoked yet; returns null when it is missing or already revoked. */
export async function revokeLearningPathCertificate(
  certificateId: string,
  values: { revokedAt: string; revokedBy: string; revokeReason: string },
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCertificateIssue | null> {
  try {
    const [updated] = await dbClient
      .update(schema.learningPathCertificateIssue)
      .set({ ...values, status: 'revoked' })
      .where(
        and(
          eq(schema.learningPathCertificateIssue.id, certificateId),
          isNull(schema.learningPathCertificateIssue.revokedAt)
        )
      )
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('revokeLearningPathCertificate error:', error);
    throw new Error(
      `Failed to revoke learning path certificate: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Clears the revocation of a revoked certificate; returns null when it is missing or not revoked. */
export async function reinstateLearningPathCertificate(
  certificateId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCertificateIssue | null> {
  try {
    const [updated] = await dbClient
      .update(schema.learningPathCertificateIssue)
      .set({ revokedAt: null, revokedBy: null, revokeReason: null, status: 'valid' })
      .where(
        and(
          eq(schema.learningPathCertificateIssue.id, certificateId),
          isNotNull(schema.learningPathCertificateIssue.revokedAt)
        )
      )
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('reinstateLearningPathCertificate error:', error);
    throw new Error(
      `Failed to reinstate learning path certificate: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function insertLearningPathCertificateEvent(
  values: TNewLearningPathCertificateIssueEvent,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCertificateIssueEvent> {
  try {
    const [row] = await dbClient.insert(schema.learningPathCertificateIssueEvent).values(values).returning();

    return row;
  } catch (error) {
    console.error('insertLearningPathCertificateEvent error:', error);
    throw new Error(
      `Failed to insert learning path certificate event: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Lists a certificate's activity log, newest first, with the name of the person who acted. */
export async function listLearningPathCertificateEvents(certificateIssueId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select({
        id: schema.learningPathCertificateIssueEvent.id,
        action: schema.learningPathCertificateIssueEvent.action,
        actorId: schema.learningPathCertificateIssueEvent.actorId,
        actorName: schema.profile.fullname,
        reason: schema.learningPathCertificateIssueEvent.reason,
        createdAt: schema.learningPathCertificateIssueEvent.createdAt
      })
      .from(schema.learningPathCertificateIssueEvent)
      .leftJoin(schema.profile, eq(schema.profile.id, schema.learningPathCertificateIssueEvent.actorId))
      .where(eq(schema.learningPathCertificateIssueEvent.certificateIssueId, certificateIssueId))
      .orderBy(desc(schema.learningPathCertificateIssueEvent.createdAt));
  } catch (error) {
    console.error('listLearningPathCertificateEvents error:', error);
    throw new Error(
      `Failed to list learning path certificate events: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Replaces the custom metadata of a certificate. Returns null when the certificate does not exist or is revoked, so
 * a revoked certificate cannot be edited.
 */
export async function updateLearningPathCertificateMetadata(
  certificateId: string,
  metadata: Record<string, string>,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCertificateIssue | null> {
  try {
    const [updated] = await dbClient
      .update(schema.learningPathCertificateIssue)
      .set({ metadata })
      .where(
        and(
          eq(schema.learningPathCertificateIssue.id, certificateId),
          isNull(schema.learningPathCertificateIssue.revokedAt)
        )
      )
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('updateLearningPathCertificateMetadata error:', error);
    throw new Error(
      `Failed to update learning path certificate metadata: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

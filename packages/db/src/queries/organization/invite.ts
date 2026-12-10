import type {
  TNewOrganizationInvite,
  TNewOrganizationInviteAudit,
  TOrganizationInvite,
  TOrganizationInviteAudit,
  TNewOrganizationmember,
  TOrganizationmember
} from '@db/types';
import * as schema from '@db/schema';

import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

/** Inserts one organization invite. Accepts a transaction client. */
export async function createOrganizationInvite(
  values: TNewOrganizationInvite,
  dbClient: DbOrTxClient = db
): Promise<TOrganizationInvite> {
  try {
    const [created] = await dbClient.insert(schema.organizationInvite).values(values).returning();

    if (!created) {
      throw new Error('Failed to create organization invite');
    }

    return created;
  } catch (error) {
    console.error('createOrganizationInvite error:', error);
    throw new Error(
      `Failed to create organization invite: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Inserts several organization invites in one statement. Accepts a transaction client. */
export async function createOrganizationInvites(
  values: TNewOrganizationInvite[],
  dbClient: DbOrTxClient = db
): Promise<TOrganizationInvite[]> {
  if (values.length === 0) {
    return [];
  }

  try {
    return await dbClient.insert(schema.organizationInvite).values(values).returning();
  } catch (error) {
    console.error('createOrganizationInvites error:', error);
    throw new Error(
      `Failed to create organization invites: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function createOrganizationInviteAudit(
  values: TNewOrganizationInviteAudit
): Promise<TOrganizationInviteAudit> {
  try {
    const [created] = await db.insert(schema.organizationInviteAudit).values(values).returning();

    if (!created) {
      throw new Error('Failed to create organization invite audit event');
    }

    return created;
  } catch (error) {
    console.error('createOrganizationInviteAudit error:', error);
    throw new Error(
      `Failed to create organization invite audit event: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function createOrganizationInviteAudits(
  values: TNewOrganizationInviteAudit[],
  dbClient: DbOrTxClient = db
): Promise<TOrganizationInviteAudit[]> {
  if (values.length === 0) {
    return [];
  }

  try {
    return await dbClient.insert(schema.organizationInviteAudit).values(values).returning();
  } catch (error) {
    console.error('createOrganizationInviteAudits error:', error);
    throw new Error(
      `Failed to create organization invite audit events: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function revokeActiveOrganizationInvitesByEmails(
  organizationId: string,
  emails: string[],
  revokedByProfileId: string,
  dbClient: DbOrTxClient = db
): Promise<TOrganizationInvite[]> {
  if (emails.length === 0) {
    return [];
  }

  try {
    const updated = await dbClient
      .update(schema.organizationInvite)
      .set({
        isRevoked: true,
        revokedByProfileId,
        revokedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          inArray(schema.organizationInvite.email, emails),
          eq(schema.organizationInvite.isRevoked, false),
          isNull(schema.organizationInvite.acceptedAt)
        )
      )
      .returning();

    return updated;
  } catch (error) {
    console.error('revokeExistingOrganizationInvites error:', error);
    throw new Error(
      `Failed to revoke existing organization invites: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Takes a transaction-scoped advisory lock per (org, email), in sorted order.
 * `FOR UPDATE` cannot lock rows that do not exist yet, so two concurrent
 * first-time invites for the same address would otherwise both insert a live
 * invite. Must run inside a transaction; locks release on commit/rollback.
 */
export async function lockOrganizationInviteEmails(
  organizationId: string,
  emails: string[],
  dbClient: DbOrTxClient
): Promise<void> {
  const normalized = [...new Set(emails.map((email) => email.toLowerCase().trim()))].filter(Boolean).sort();

  try {
    for (const email of normalized) {
      await dbClient.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${organizationId}:${email}`}))`);
    }
  } catch (error) {
    console.error('lockOrganizationInviteEmails error:', error);
    throw new Error(
      `Failed to lock organization invite emails: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Active (unrevoked, unaccepted, unexpired) invites for the given emails,
 * locked FOR UPDATE so concurrent supersede runs serialize on the same rows
 * instead of creating duplicate live invites.
 */
export async function getActiveOrganizationInvitesByEmails(
  organizationId: string,
  emails: string[],
  dbClient: DbOrTxClient = db
): Promise<TOrganizationInvite[]> {
  const normalized = [...new Set(emails.map((email) => email.toLowerCase().trim()))].filter(Boolean);

  if (normalized.length === 0) {
    return [];
  }

  try {
    return await dbClient
      .select()
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          inArray(schema.organizationInvite.email, normalized),
          eq(schema.organizationInvite.isRevoked, false),
          isNull(schema.organizationInvite.acceptedAt),
          gt(schema.organizationInvite.expiresAt, sql`NOW()`)
        )
      )
      .orderBy(asc(schema.organizationInvite.id))
      .for('update');
  } catch (error) {
    console.error('getActiveOrganizationInvitesByEmails error:', error);
    throw new Error(
      `Failed to get active organization invites: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Revokes the given invite rows (used when superseding them with a merged
 * invite). Returns the revoked rows.
 */
export async function revokeOrganizationInvitesByIds(
  inviteIds: string[],
  revokedByProfileId: string,
  dbClient: DbOrTxClient = db
): Promise<TOrganizationInvite[]> {
  if (inviteIds.length === 0) {
    return [];
  }

  try {
    return await dbClient
      .update(schema.organizationInvite)
      .set({
        isRevoked: true,
        revokedByProfileId,
        revokedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
      .where(inArray(schema.organizationInvite.id, inviteIds))
      .returning();
  } catch (error) {
    console.error('revokeOrganizationInvitesByIds error:', error);
    throw new Error(
      `Failed to revoke organization invites: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Updates every unaccepted invite for this email to the given role.
 */
export async function updateActiveOrganizationInviteRoleByEmail(
  organizationId: string,
  email: string,
  roleId: number,
  dbClient: DbOrTxClient = db
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) {
    return;
  }

  const updatedAt = new Date().toISOString();

  try {
    await dbClient
      .update(schema.organizationInvite)
      .set({
        roleId,
        updatedAt
      })
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          sql`lower(${schema.organizationInvite.email}) = ${normalizedEmail}`,
          eq(schema.organizationInvite.isRevoked, false),
          isNull(schema.organizationInvite.acceptedAt)
        )
      );
  } catch (error) {
    console.error('updateActiveOrganizationInviteRoleByEmail error:', error);
    throw new Error('Failed to update organization invite role');
  }
}

export type TOrganizationInviteTokenData = {
  invite: TOrganizationInvite;
  organization: {
    id: string;
    name: string;
    siteName: string;
    avatarUrl: string | null;
  };
};

/** List rows for the notification panel: the token data plus the org avatar. */
export type TPendingOrgInviteListItem = TOrganizationInviteTokenData;

export async function getOrganizationInviteByTokenHash(
  tokenHash: string
): Promise<TOrganizationInviteTokenData | null> {
  try {
    const [result] = await db
      .select({
        invite: schema.organizationInvite,
        organization: {
          id: schema.organization.id,
          name: schema.organization.name,
          siteName: schema.organization.siteName,
          avatarUrl: schema.organization.avatarUrl
        }
      })
      .from(schema.organizationInvite)
      .innerJoin(schema.organization, eq(schema.organizationInvite.organizationId, schema.organization.id))
      .where(eq(schema.organizationInvite.tokenHash, tokenHash))
      .limit(1);

    if (!result) {
      return null;
    }

    return {
      ...result,
      organization: {
        ...result.organization,
        siteName: result.organization.siteName ?? ''
      }
    };
  } catch (error) {
    console.error('getOrganizationInviteByTokenHash error:', error);
    throw new Error(
      `Failed to get organization invite by token: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function markOrganizationInviteAccepted(
  inviteId: string,
  profileId: string
): Promise<TOrganizationInvite | null> {
  try {
    const [updated] = await db
      .update(schema.organizationInvite)
      .set({
        acceptedAt: new Date().toISOString(),
        acceptedByProfileId: profileId,
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.organizationInvite.id, inviteId), isNull(schema.organizationInvite.acceptedAt)))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('markOrganizationInviteAccepted error:', error);
    throw new Error(
      `Failed to mark organization invite accepted: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Checks whether the given email has at least one active (non-revoked,
 * non-accepted, non-expired) organization invite in the specified org.
 */
export async function hasActiveOrganizationInviteForEmail(organizationId: string, email: string): Promise<boolean> {
  try {
    const normalizedEmail = email.toLowerCase().trim();

    const [result] = await db
      .select({ id: schema.organizationInvite.id })
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          eq(schema.organizationInvite.email, normalizedEmail),
          eq(schema.organizationInvite.isRevoked, false),
          isNull(schema.organizationInvite.acceptedAt),
          gt(schema.organizationInvite.expiresAt, sql`NOW()`)
        )
      )
      .limit(1);

    return !!result;
  } catch (error) {
    console.error('hasActiveOrganizationInviteForEmail error:', error);
    return false;
  }
}

export type TLatestOrgInviteByEmail = {
  email: string;
  acceptedAt: string | null;
  isRevoked: boolean;
  expiresAt: string;
  createdAt: string;
};

/**
 * Returns the latest invite per email (by created_at) for the given org and email list.
 */
export async function getLatestOrgInvitesByEmails(
  organizationId: string,
  emails: string[]
): Promise<TLatestOrgInviteByEmail[]> {
  if (emails.length === 0) {
    return [];
  }

  const normalized = [...new Set(emails.map((e) => e.toLowerCase().trim()))].filter(Boolean);
  if (normalized.length === 0) {
    return [];
  }

  try {
    const rows = await db
      .select({
        email: schema.organizationInvite.email,
        acceptedAt: schema.organizationInvite.acceptedAt,
        isRevoked: schema.organizationInvite.isRevoked,
        expiresAt: schema.organizationInvite.expiresAt,
        createdAt: schema.organizationInvite.createdAt
      })
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          inArray(schema.organizationInvite.email, normalized)
        )
      );

    const latestByEmail = new Map<string, TLatestOrgInviteByEmail>();
    for (const row of rows) {
      if (!row.email) continue;

      const key = row.email.toLowerCase();
      const existing = latestByEmail.get(key);
      if (!existing || new Date(row.createdAt) > new Date(existing.createdAt)) {
        latestByEmail.set(key, { ...row, email: row.email });
      }
    }

    return Array.from(latestByEmail.values());
  } catch (error) {
    console.error('getLatestOrgInvitesByEmails error:', error);
    throw new Error(
      `Failed to get latest organization invites by emails: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns the latest active (non-revoked, non-accepted, non-expired) org invite for a given org+email.
 * Used to surface a pending invite to a logged-in student on the LMS dashboard.
 */
/**
 * Active pending org invites for an email across every organization. Unlike
 * `getActivePendingOrgInviteForEmail` this is not scoped to one org, so it can surface an
 * invite to an org the user is not currently viewing.
 */
export async function getActivePendingOrgInvitesForEmail(email: string): Promise<TPendingOrgInviteListItem[]> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) {
    return [];
  }

  try {
    const rows = await db
      .select({
        invite: schema.organizationInvite,
        organization: {
          id: schema.organization.id,
          name: schema.organization.name,
          siteName: schema.organization.siteName,
          avatarUrl: schema.organization.avatarUrl
        }
      })
      .from(schema.organizationInvite)
      .innerJoin(schema.organization, eq(schema.organizationInvite.organizationId, schema.organization.id))
      .where(
        and(
          eq(schema.organizationInvite.email, normalized),
          eq(schema.organizationInvite.isRevoked, false),
          isNull(schema.organizationInvite.acceptedAt),
          gt(schema.organizationInvite.expiresAt, sql`NOW()`)
        )
      )
      .orderBy(desc(schema.organizationInvite.createdAt));

    return rows.map((row) => ({
      ...row,
      organization: { ...row.organization, siteName: row.organization.siteName ?? '' }
    }));
  } catch (error) {
    console.error('getActivePendingOrgInvitesForEmail error:', error);
    throw new Error(
      `Failed to get active pending org invites: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getActivePendingOrgInviteForEmail(
  organizationId: string,
  email: string
): Promise<{ invite: TOrganizationInvite; organization: { id: string; name: string; siteName: string } } | null> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) {
    return null;
  }

  try {
    const [row] = await db
      .select({
        invite: schema.organizationInvite,
        organization: {
          id: schema.organization.id,
          name: schema.organization.name,
          siteName: schema.organization.siteName
        }
      })
      .from(schema.organizationInvite)
      .innerJoin(schema.organization, eq(schema.organizationInvite.organizationId, schema.organization.id))
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          eq(schema.organizationInvite.email, normalized),
          eq(schema.organizationInvite.isRevoked, false),
          isNull(schema.organizationInvite.acceptedAt),
          gt(schema.organizationInvite.expiresAt, sql`NOW()`)
        )
      )
      .orderBy(desc(schema.organizationInvite.createdAt))
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      ...row,
      organization: { ...row.organization, siteName: row.organization.siteName ?? '' }
    };
  } catch (error) {
    console.error('getActivePendingOrgInviteForEmail error:', error);
    throw new Error(
      `Failed to get active pending org invite: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Latest organization_invite row for an org + email (by created_at), for metadata when resending.
 */
export async function getLatestOrganizationInviteRowByOrgAndEmail(
  organizationId: string,
  email: string
): Promise<TOrganizationInvite | null> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) {
    return null;
  }

  try {
    const [row] = await db
      .select()
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          eq(schema.organizationInvite.email, normalized)
        )
      )
      .orderBy(desc(schema.organizationInvite.createdAt))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getLatestOrganizationInviteRowByOrgAndEmail error:', error);
    throw new Error(
      `Failed to get latest organization invite: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * The metadata of the latest invite of any status (including revoked) for each email in the organization, newest by
 * created_at. Emails without an invite are absent from the result.
 */
export async function getLatestOrganizationInviteMetadataByEmails(
  organizationId: string,
  emails: string[],
  dbClient: DbOrTxClient = db
): Promise<{ email: string; metadata: unknown }[]> {
  const normalized = [...new Set(emails.map((email) => email.toLowerCase().trim()).filter(Boolean))];
  if (normalized.length === 0) {
    return [];
  }

  try {
    const rows = await dbClient
      .selectDistinctOn([schema.organizationInvite.email], {
        email: schema.organizationInvite.email,
        metadata: schema.organizationInvite.metadata
      })
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          inArray(schema.organizationInvite.email, normalized)
        )
      )
      .orderBy(schema.organizationInvite.email, desc(schema.organizationInvite.createdAt));

    return rows.flatMap((row) => (row.email ? [{ email: row.email, metadata: row.metadata }] : []));
  } catch (error) {
    console.error('getLatestOrganizationInviteMetadataByEmails error:', error);
    throw new Error('Failed to get latest organization invites');
  }
}

export type TOrganizationInviteAcceptRow = {
  invite: TOrganizationInvite;
  organization: {
    id: string;
    name: string;
    siteName: string;
  };
};

export async function selectOrganizationInviteWithOrgByTokenHash(
  dbClient: DbOrTxClient,
  tokenHash: string
): Promise<TOrganizationInviteAcceptRow | null> {
  try {
    const [row] = await dbClient
      .select({
        invite: schema.organizationInvite,
        organization: {
          id: schema.organization.id,
          name: schema.organization.name,
          siteName: schema.organization.siteName
        }
      })
      .from(schema.organizationInvite)
      .innerJoin(schema.organization, eq(schema.organizationInvite.organizationId, schema.organization.id))
      .where(eq(schema.organizationInvite.tokenHash, tokenHash))
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      ...row,
      organization: { ...row.organization, siteName: row.organization.siteName ?? '' }
    };
  } catch (error) {
    console.error('selectOrganizationInviteWithOrgByTokenHash error:', error);
    throw new Error(`Failed to load organization invite: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function selectOrganizationInviteWithOrgByInviteId(
  dbClient: DbOrTxClient,
  inviteId: string
): Promise<TOrganizationInviteAcceptRow | null> {
  try {
    const [row] = await dbClient
      .select({
        invite: schema.organizationInvite,
        organization: {
          id: schema.organization.id,
          name: schema.organization.name,
          siteName: schema.organization.siteName
        }
      })
      .from(schema.organizationInvite)
      .innerJoin(schema.organization, eq(schema.organizationInvite.organizationId, schema.organization.id))
      .where(eq(schema.organizationInvite.id, inviteId))
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      ...row,
      organization: { ...row.organization, siteName: row.organization.siteName ?? '' }
    };
  } catch (error) {
    console.error('selectOrganizationInviteWithOrgByInviteId error:', error);
    throw new Error(`Failed to load organization invite: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function selectOrganizationMemberByOrgAndNormalizedEmail(
  dbClient: DbOrTxClient,
  organizationId: string,
  normalizedEmail: string
) {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.email, normalizedEmail)
        )
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('selectOrganizationMemberByOrgAndNormalizedEmail error:', error);
    throw new Error(`Failed to load organization member: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function selectOrganizationMemberByOrgAndProfile(
  dbClient: DbOrTxClient,
  organizationId: string,
  profileId: string
) {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.profileId, profileId)
        )
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('selectOrganizationMemberByOrgAndProfile error:', error);
    throw new Error(`Failed to load organization member: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function updateOrganizationMemberById(
  dbClient: DbOrTxClient,
  memberId: number,
  data: Partial<TNewOrganizationmember>
) {
  try {
    await dbClient.update(schema.organizationmember).set(data).where(eq(schema.organizationmember.id, memberId));
  } catch (error) {
    console.error('updateOrganizationMemberById error:', error);
    throw new Error(
      `Failed to update organization member: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Links an email-only member row to a profile and marks it verified, but only while the row still
 * belongs to the organization, has the given email and role, is ACTIVE and has no profile.
 * Returns the linked row, or null when the row no longer matches.
 */
export async function linkEmailOnlyOrganizationMember(
  dbClient: DbOrTxClient,
  params: { memberId: number; organizationId: string; email: string; roleId: number; profileId: string }
): Promise<TOrganizationmember | null> {
  const { memberId, organizationId, email, roleId, profileId } = params;

  try {
    const [linkedMember] = await dbClient
      .update(schema.organizationmember)
      .set({ profileId, verified: true })
      .where(
        and(
          eq(schema.organizationmember.id, memberId),
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.email, email),
          eq(schema.organizationmember.roleId, roleId),
          eq(schema.organizationmember.status, 'ACTIVE'),
          isNull(schema.organizationmember.profileId)
        )
      )
      .returning();

    return linkedMember ?? null;
  } catch (error) {
    console.error('linkEmailOnlyOrganizationMember error:', error);
    throw new Error(`Failed to link organization member: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function claimPendingOrganizationInvite(
  dbClient: DbOrTxClient,
  inviteId: string,
  acceptedByProfileId: string
): Promise<{ id: string } | undefined> {
  try {
    const [acceptedInvite] = await dbClient
      .update(schema.organizationInvite)
      .set({
        acceptedAt: new Date().toISOString(),
        acceptedByProfileId,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(schema.organizationInvite.id, inviteId),
          eq(schema.organizationInvite.isRevoked, false),
          isNull(schema.organizationInvite.acceptedAt)
        )
      )
      .returning({
        id: schema.organizationInvite.id
      });

    return acceptedInvite;
  } catch (error) {
    console.error('claimPendingOrganizationInvite error:', error);
    throw new Error(
      `Failed to finalize organization invite: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

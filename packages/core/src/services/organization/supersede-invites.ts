import crypto from 'node:crypto';

import { type DbOrTxClient } from '@cio/db/drizzle';
import type { TOrganizationInvite } from '@cio/db/types';
import {
  createOrganizationInviteAudits,
  createOrganizationInvites,
  getLatestOrganizationInviteRowsByEmails,
  getStaffEmailsInOrganization,
  listLiveStudentOrgInvitesForEmail,
  lockOrganizationForUpdate,
  lockOrganizationMemberEmail,
  markOrganizationInvitesSuperseded,
  revokeOpenStudentOrgInvitesForEmail,
  updateLiveOrganizationInviteMetadata
} from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import {
  mergeInviteIdLists,
  parseCohortIdsFromInviteMetadata,
  parseCourseIdsFromInviteMetadata,
  parseMigrationCourseIdsFromInviteMetadata,
  parsePathIdsFromInviteMetadata
} from '@cio/utils/functions/invite-metadata';

import { ORG_INVITE_EXPIRY_MS } from '../learning-path/path-invite-utils';

type TInviteResources = { courseIds: string[]; cohortIds: string[]; pathIds: string[] };

type TNewInviteRow = Parameters<typeof createOrganizationInvites>[0][number];

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function normalizeEmails(emails: string[]): string[] {
  return [...new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))];
}

function uniqueIds(ids: string[] | undefined): string[] {
  return [...new Set((ids ?? []).filter(Boolean))];
}

function readResources(metadata: unknown): TInviteResources {
  const courseIds = parseCourseIdsFromInviteMetadata(metadata);
  const cohortIds = parseCohortIdsFromInviteMetadata(metadata);
  const pathIds = parsePathIdsFromInviteMetadata(metadata);

  return { courseIds, cohortIds, pathIds };
}

function readFullname(metadata: unknown): string | undefined {
  if (!metadata || typeof metadata !== 'object') return undefined;

  const fullname = (metadata as Record<string, unknown>).fullname;

  return typeof fullname === 'string' && fullname.trim() ? fullname.trim() : undefined;
}

function isExpiredRenewalSource(invite: TOrganizationInvite | undefined): invite is TOrganizationInvite {
  if (!invite || invite.isRevoked || invite.acceptedAt) return false;

  return new Date(invite.expiresAt).getTime() <= Date.now();
}

function sameIds(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((id) => right.includes(id));
}

function sameResources(left: TInviteResources, right: TInviteResources): boolean {
  return (
    sameIds(left.courseIds, right.courseIds) &&
    sameIds(left.cohortIds, right.cohortIds) &&
    sameIds(left.pathIds, right.pathIds)
  );
}

function isEmpty(resources: TInviteResources): boolean {
  return resources.courseIds.length === 0 && resources.cohortIds.length === 0 && resources.pathIds.length === 0;
}

function mergeResources(sources: TInviteResources[]): TInviteResources {
  const courseIds = mergeInviteIdLists(...sources.map((resources) => resources.courseIds));
  const cohortIds = mergeInviteIdLists(...sources.map((resources) => resources.cohortIds));
  const pathIds = mergeInviteIdLists(...sources.map((resources) => resources.pathIds));

  return { courseIds, cohortIds, pathIds };
}

/**
 * Emails that must not receive a student invite: staff members or holders of a live ADMIN/TUTOR invite.
 */
export async function getStaffInvitedEmails(
  orgId: string,
  emails: string[],
  dbClient: DbOrTxClient
): Promise<Set<string>> {
  return getStaffEmailsInOrganization(orgId, normalizeEmails(emails), dbClient);
}

export type TSupersedeStudentOrgInvitesParams = {
  orgId: string;
  emails: string[];
  courseIds?: string[];
  cohortIds?: string[];
  pathIds?: string[];
  removeCourseIds?: string[];
  removeCohortIds?: string[];
  invitedByProfileId: string;
  fullnamesByEmail?: Map<string, string>;
  source?: string;
  /** Courses to label as migrated; labels already on the email's invites are kept while their course stays on it. */
  migrationCourseIds?: string[];
  /**
   * `always` issues a fresh token (an explicit send); `when-changed` keeps a live invite that already covers everything;
   * `expand` also adds to a single live invite in place, keeping its token and moving its expiry to the later of the
   * current one and a fresh default; it is not emailed or audited.
   */
  reissue?: 'always' | 'when-changed' | 'expand';
};

export type TSupersedeStudentOrgInvitesResult = {
  revoked: TOrganizationInvite[];
  created: TOrganizationInvite[];
  unchanged: TOrganizationInvite[];
  expanded: TOrganizationInvite[];
  inviteByEmail: Map<string, TOrganizationInvite>;
  tokenByEmail: Map<string, string>;
  addedCourseIdsByEmail: Map<string, string[]>;
  removedCourseIdsByEmail: Map<string, string[]>;
  skippedStaff: string[];
};

/**
 * Keeps one live student invite per (org, email) on `dbClient`, which must be a transaction so the locks hold until
 * commit. Adds and removes resources against the live invite (renewing an expired one), replaces it with a fresh
 * token, and records the successor on the replaced rows so their links still resolve; `reissue` can keep the live
 * invite instead. Removing the last resource revokes the invite without a replacement, and only removing from an
 * expired invite keeps its expiry, so the access left on it isn't renewed. Staff emails are skipped. Locks the
 * organization, then each email in sorted order, the same order as identity binding.
 */
export async function supersedeStudentOrgInvites(
  dbClient: DbOrTxClient,
  params: TSupersedeStudentOrgInvitesParams
): Promise<TSupersedeStudentOrgInvitesResult> {
  const result: TSupersedeStudentOrgInvitesResult = {
    revoked: [],
    created: [],
    unchanged: [],
    expanded: [],
    inviteByEmail: new Map(),
    tokenByEmail: new Map(),
    addedCourseIdsByEmail: new Map(),
    removedCourseIdsByEmail: new Map(),
    skippedStaff: []
  };
  const emails = normalizeEmails(params.emails);
  if (emails.length === 0) return result;

  try {
    const staffEmails = await getStaffInvitedEmails(params.orgId, emails, dbClient);
    const eligible = emails.filter((email) => !staffEmails.has(email));
    result.skippedStaff = emails.filter((email) => staffEmails.has(email));

    const add: TInviteResources = {
      courseIds: uniqueIds(params.courseIds),
      cohortIds: uniqueIds(params.cohortIds),
      pathIds: uniqueIds(params.pathIds)
    };
    const removeCourseIds = new Set(uniqueIds(params.removeCourseIds));
    const removeCohortIds = new Set(uniqueIds(params.removeCohortIds));
    const isRemoval = removeCourseIds.size > 0 || removeCohortIds.size > 0;
    const isOnlyRemoval = isRemoval && isEmpty(add);
    const expiresAt = new Date(Date.now() + ORG_INVITE_EXPIRY_MS).toISOString();

    await lockOrganizationForUpdate(params.orgId, dbClient);
    for (const email of [...eligible].sort()) {
      await lockOrganizationMemberEmail(dbClient, params.orgId, email);
    }

    const latestRows = await getLatestOrganizationInviteRowsByEmails(params.orgId, eligible, dbClient);
    const latestByEmail = new Map(latestRows.map((row) => [(row.email ?? '').toLowerCase(), row]));
    const pendingRows: { email: string; token: string; replacedIds: string[]; row: TNewInviteRow }[] = [];

    for (const email of eligible) {
      const live = await listLiveStudentOrgInvitesForEmail(params.orgId, email, dbClient);
      const latest = latestByEmail.get(email);
      const expiredInvite = isExpiredRenewalSource(latest) ? latest : undefined;
      const renewal = expiredInvite ? [readResources(expiredInvite.metadata)] : [];
      const before = mergeResources([...live.map((invite) => readResources(invite.metadata)), ...renewal]);
      const withAdded = mergeResources([before, add]);
      const merged: TInviteResources = {
        courseIds: withAdded.courseIds.filter((id) => !removeCourseIds.has(id)),
        cohortIds: withAdded.cohortIds.filter((id) => !removeCohortIds.has(id)),
        pathIds: withAdded.pathIds
      };
      const migrationCourseIds = mergeInviteIdLists(
        ...live.map((invite) => parseMigrationCourseIdsFromInviteMetadata(invite.metadata)),
        isExpiredRenewalSource(latest) ? parseMigrationCourseIdsFromInviteMetadata(latest?.metadata) : [],
        uniqueIds(params.migrationCourseIds)
      ).filter((id) => merged.courseIds.includes(id));

      result.addedCourseIdsByEmail.set(
        email,
        merged.courseIds.filter((id) => !before.courseIds.includes(id))
      );
      result.removedCourseIdsByEmail.set(
        email,
        before.courseIds.filter((id) => !merged.courseIds.includes(id))
      );

      const liveInvite = live[0];
      const liveInviteCoversAll = liveInvite ? sameResources(readResources(liveInvite.metadata), merged) : false;
      const keepsLive = params.reissue === 'when-changed' || params.reissue === 'expand';
      if (liveInvite && live.length === 1 && keepsLive && liveInviteCoversAll) {
        result.unchanged.push(liveInvite);
        result.inviteByEmail.set(email, liveInvite);
        continue;
      }

      if (liveInvite && live.length === 1 && params.reissue === 'expand' && !isRemoval) {
        const expanded = await updateLiveOrganizationInviteMetadata(
          dbClient,
          params.orgId,
          liveInvite.id,
          {
            ...((liveInvite.metadata as Record<string, unknown> | null) ?? {}),
            courseIds: merged.courseIds.length > 0 ? merged.courseIds : undefined,
            cohortIds: merged.cohortIds.length > 0 ? merged.cohortIds : undefined,
            pathIds: merged.pathIds.length > 0 ? merged.pathIds : undefined,
            migrationCourseIds: migrationCourseIds.length > 0 ? migrationCourseIds : undefined
          },
          expiresAt
        );
        if (expanded) {
          result.expanded.push(expanded);
          result.inviteByEmail.set(email, expanded);
          continue;
        }
      }

      const revoked = await revokeOpenStudentOrgInvitesForEmail(
        params.orgId,
        email,
        params.invitedByProfileId,
        dbClient
      );
      result.revoked.push(...revoked);

      if (isRemoval && isEmpty(merged)) continue;

      const keptExpiry = isOnlyRemoval && live.length === 0 ? expiredInvite?.expiresAt : undefined;

      const token = generateToken();
      pendingRows.push({
        email,
        token,
        replacedIds: revoked.map((invite) => invite.id),
        row: {
          organizationId: params.orgId,
          roleId: ROLE.STUDENT,
          email,
          tokenHash: hashToken(token),
          createdByProfileId: params.invitedByProfileId,
          expiresAt: keptExpiry ?? expiresAt,
          isRevoked: false,
          metadata: {
            source: params.source ?? 'AUDIENCE_IMPORT',
            courseIds: merged.courseIds.length > 0 ? merged.courseIds : undefined,
            cohortIds: merged.cohortIds.length > 0 ? merged.cohortIds : undefined,
            pathIds: merged.pathIds.length > 0 ? merged.pathIds : undefined,
            migrationCourseIds: migrationCourseIds.length > 0 ? migrationCourseIds : undefined,
            fullname: params.fullnamesByEmail?.get(email) ?? readFullname(latest?.metadata)
          }
        }
      });
    }

    result.created = await createOrganizationInvites(
      pendingRows.map((pending) => pending.row),
      dbClient
    );

    for (const invite of result.created) {
      const email = (invite.email ?? '').toLowerCase();
      const pending = pendingRows.find((row) => row.email === email);
      result.inviteByEmail.set(email, invite);
      if (!pending) continue;

      result.tokenByEmail.set(email, pending.token);
      await markOrganizationInvitesSuperseded(dbClient, pending.replacedIds, invite.id);
    }

    return result;
  } catch (error) {
    console.error('supersedeStudentOrgInvites error:', error);
    throw new Error(
      `Failed to supersede student org invites: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export type TIssuedStudentOrgInvite = {
  email: string;
  inviteId: string;
  token: string;
  expiresAt: string;
};

/** The invites a supersede issued a fresh token for, which are the ones to email. */
export function listIssuedStudentOrgInvites(result: TSupersedeStudentOrgInvitesResult): TIssuedStudentOrgInvite[] {
  return result.created.flatMap((invite) => {
    const email = (invite.email ?? '').toLowerCase();
    const token = result.tokenByEmail.get(email);

    return token ? [{ email, inviteId: invite.id, token, expiresAt: invite.expiresAt }] : [];
  });
}

/**
 * Writes REVOKED audits (with `mergedInto`) for the invites a supersede replaced and CREATED audits for the ones it
 * issued, on the caller's transaction. For callers that do not emit invite webhooks after commit.
 */
export async function recordSupersedeAudits(
  dbClient: DbOrTxClient,
  input: { orgId: string; actorProfileId: string },
  result: TSupersedeStudentOrgInvitesResult
): Promise<void> {
  const revokedAudits = result.revoked.map((invite) => {
    const email = (invite.email ?? '').toLowerCase();
    const successor = result.created.find((created) => (created.email ?? '').toLowerCase() === email);

    return {
      inviteId: invite.id,
      organizationId: input.orgId,
      eventType: 'REVOKED' as const,
      actorProfileId: input.actorProfileId,
      targetEmail: email,
      ipAddress: null,
      userAgent: null,
      metadata: { mergedInto: successor?.id ?? null }
    };
  });
  const createdAudits = result.created.map((invite) => {
    const resources = readResources(invite.metadata);

    return {
      inviteId: invite.id,
      organizationId: input.orgId,
      eventType: 'CREATED' as const,
      actorProfileId: input.actorProfileId,
      targetEmail: (invite.email ?? '').toLowerCase(),
      ipAddress: null,
      userAgent: null,
      metadata: {
        roleId: ROLE.STUDENT,
        roleName: 'Student',
        expiresAt: invite.expiresAt,
        ...(resources.courseIds.length > 0 ? { courseIds: resources.courseIds } : {}),
        ...(resources.cohortIds.length > 0 ? { cohortIds: resources.cohortIds } : {}),
        ...(resources.pathIds.length > 0 ? { pathIds: resources.pathIds } : {})
      }
    };
  });
  const audits = [...revokedAudits, ...createdAudits];

  if (audits.length === 0) return;

  await createOrganizationInviteAudits(audits, dbClient);
}

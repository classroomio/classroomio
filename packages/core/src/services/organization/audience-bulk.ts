import { type DbOrTxClient, db } from '@cio/db/drizzle';
import {
  type BulkAudienceMemberRow,
  type MemberAuditEntry,
  type OrganizationMemberAuditEvent,
  type OrganizationMemberStatus,
  bulkDeleteOrganizationAudienceMembers,
  bulkUpdateOrganizationMemberStatus,
  deleteCohortMembershipsForOrgProfiles,
  deleteGroupMembershipsForOrgProfiles,
  deleteProgramMembershipsForOrgProfiles,
  getBulkAudienceMembersByIds,
  lockLearningPathMembersForOrgProfiles,
  softRemoveLearningPathMembershipsForOrgProfiles,
  recordOrganizationMemberAudit,
  revokeActiveOrganizationInvitesByEmails
} from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import type { TAudienceBulkAction } from '@cio/utils/validation/organization';

import { emitOrganizationMemberUpdatedWebhookEvent, emitOrganizationMemberWebhookEvent } from '../webhook/emit';
import { type StudentSeatCandidate, StudentCapacityError, checkStudentCapacity } from './student-capacity';

/**
 * The applier, shared by the API's synchronous path and the queue worker.
 *
 * It lives here rather than in `@cio/api` because `@cio/api` already imports
 * `@cio/jobs`, so a worker importing the API would close a package cycle.
 * Duplicating destructive logic — the delete gate, the audit rows, invite
 * revocation — was the alternative, and a worse one.
 */

/** Carries a code so the API can map it to an `AppError` without string matching. */
export class AudienceBulkError extends Error {
  constructor(
    readonly code: 'NO_MATCHING_MEMBERS' | 'DELETE_NOT_ARCHIVED',
    message: string,
    readonly meta: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'AudienceBulkError';
  }
}

export type BulkApplyOutcome = {
  requested: number;
  succeeded: number;
  failed: { memberId: number; reason: string }[];
  /** The ids that actually changed, for the undo token. */
  changedIds: number[];
  /** The status applied, so undo can skip members changed since. */
  appliedStatus?: OrganizationMemberStatus;
};

const ACTION_TO_STATUS: Record<Exclude<TAudienceBulkAction, 'delete'>, OrganizationMemberStatus> = {
  archive: 'ARCHIVED',
  unarchive: 'ACTIVE'
};

const ACTION_TO_AUDIT_EVENT: Record<TAudienceBulkAction, OrganizationMemberAuditEvent> = {
  archive: 'ARCHIVED',
  unarchive: 'UNARCHIVED',
  delete: 'REMOVED'
};

export type BulkApplyInput = {
  action: TAudienceBulkAction;
  reason?: string;
  filterSnapshot?: Record<string, unknown>;
};

export type BulkApplyOptions = {
  /** Runs in the apply transaction before any change, with the people whose seats the action takes back. */
  assertSeats?: (tx: DbOrTxClient, candidates: StudentSeatCandidate[]) => Promise<unknown>;
};

/**
 * Only archived members are off the seat count, so any move out of ARCHIVED may take a seat again. The seat check
 * decides which of them are new to the account.
 */
export function listSeatsTakenBack(
  members: Pick<BulkAudienceMemberRow, 'status' | 'profileId' | 'email'>[],
  action: TAudienceBulkAction
): StudentSeatCandidate[] {
  if (action === 'archive' || action === 'delete') return [];

  return members
    .filter((member) => member.status === 'ARCHIVED')
    .map((member) => ({ profileId: member.profileId, email: member.email }));
}

/** Resolved but unchanged — usually already in the target state. */
function buildFailures(members: BulkAudienceMemberRow[], succeededIds: number[]) {
  return members
    .filter((member) => !succeededIds.includes(member.id))
    .map((member) => ({ memberId: member.id, reason: 'ALREADY_IN_STATE' }));
}

function buildAuditEntries(
  members: BulkAudienceMemberRow[],
  input: BulkApplyInput,
  actorProfileId: string
): MemberAuditEntry[] {
  return members.map((member) => ({
    memberId: member.id,
    profileId: member.profileId,
    targetEmail: member.email,
    eventType: ACTION_TO_AUDIT_EVENT[input.action],
    actorProfileId,
    reason: input.reason,
    filterSnapshot: input.filterSnapshot
  }));
}

/**
 * Permanent removal. Every resolved member must already be ARCHIVED; the UI's
 * type-to-confirm sits on top of this gate, never in place of it.
 */
async function deleteMembers(
  orgId: string,
  members: BulkAudienceMemberRow[],
  input: BulkApplyInput,
  actorProfileId: string,
  tx: DbOrTxClient
): Promise<BulkApplyOutcome> {
  const notArchived = members.filter((member) => member.status !== 'ARCHIVED');

  if (notArchived.length > 0) {
    throw new AudienceBulkError(
      'DELETE_NOT_ARCHIVED',
      `${notArchived.length} of these learners are not archived. Archive them first — deleting is only available for archived learners.`,
      { notArchivedCount: notArchived.length }
    );
  }

  const memberIds = members.map((member) => member.id);
  const profileIds = members.map((member) => member.profileId).filter((id): id is string => Boolean(id));

  // Before the delete, while the identities still exist.
  await recordOrganizationMemberAudit(orgId, buildAuditEntries(members, input, actorProfileId), tx);

  if (profileIds.length > 0) {
    await lockLearningPathMembersForOrgProfiles(orgId, profileIds, tx);
    await deleteGroupMembershipsForOrgProfiles(orgId, profileIds, tx);
    await deleteCohortMembershipsForOrgProfiles(orgId, profileIds, tx);
    await deleteProgramMembershipsForOrgProfiles(orgId, profileIds, tx);
    await softRemoveLearningPathMembershipsForOrgProfiles(orgId, profileIds, tx);
  }

  const deletedIds = await bulkDeleteOrganizationAudienceMembers(orgId, memberIds, tx);

  const emails = members
    .filter((member) => deletedIds.includes(member.id) && member.email)
    .map((member) => member.email!.toLowerCase());

  if (emails.length > 0) {
    // In-transaction: a rollback must not leave invites revoked.
    await revokeActiveOrganizationInvitesByEmails(orgId, emails, actorProfileId, tx);
  }

  return {
    requested: members.length,
    succeeded: deletedIds.length,
    failed: buildFailures(members, deletedIds),
    changedIds: deletedIds
  };
}

async function changeStatus(
  orgId: string,
  members: BulkAudienceMemberRow[],
  input: BulkApplyInput,
  actorProfileId: string,
  tx: DbOrTxClient
): Promise<BulkApplyOutcome> {
  const action = input.action as Exclude<TAudienceBulkAction, 'delete'>;
  const status = ACTION_TO_STATUS[action];
  const memberIds = members.map((member) => member.id);

  const changedIds = await bulkUpdateOrganizationMemberStatus(orgId, memberIds, status, actorProfileId, tx);
  const changed = members.filter((member) => changedIds.includes(member.id));

  await recordOrganizationMemberAudit(orgId, buildAuditEntries(changed, input, actorProfileId), tx);

  if (action === 'archive') {
    const emails = changed.filter((member) => member.email).map((member) => member.email!.toLowerCase());

    if (emails.length > 0) {
      await revokeActiveOrganizationInvitesByEmails(orgId, emails, actorProfileId, tx);
    }
  }

  return {
    requested: members.length,
    succeeded: changedIds.length,
    failed: buildFailures(members, changedIds),
    changedIds,
    appliedStatus: status
  };
}

/** Applies the action to one batch, in one transaction. */
export async function applyAudienceBulkActionToMembers(
  orgId: string,
  memberIds: number[],
  input: BulkApplyInput,
  actorProfileId: string,
  options: BulkApplyOptions = {}
): Promise<BulkApplyOutcome> {
  const { outcome, members } = await db.transaction(async (tx) => {
    const members = await getBulkAudienceMembersByIds(orgId, memberIds, tx);

    if (members.length === 0) {
      throw new AudienceBulkError('NO_MATCHING_MEMBERS', 'No matching learners to act on');
    }

    const seatCandidates = listSeatsTakenBack(members, input.action);
    if (seatCandidates.length > 0 && options.assertSeats) {
      await options.assertSeats(tx, seatCandidates);
    }

    if (input.action === 'delete') {
      const deleteOutcome = await deleteMembers(orgId, members, input, actorProfileId, tx);

      return { members, outcome: deleteOutcome };
    }

    const statusOutcome = await changeStatus(orgId, members, input, actorProfileId, tx);

    return { members, outcome: statusOutcome };
  });

  await emitBulkOutcomeWebhookEvents(orgId, members, outcome, input.action, actorProfileId);

  const loadedIds = new Set(members.map((member) => member.id));
  const notFound = memberIds
    .filter((memberId) => !loadedIds.has(memberId))
    .map((memberId) => ({ memberId, reason: 'NOT_FOUND' }));

  return { ...outcome, requested: memberIds.length, failed: [...outcome.failed, ...notFound] };
}

async function emitBulkOutcomeWebhookEvents(
  orgId: string,
  members: BulkAudienceMemberRow[],
  outcome: BulkApplyOutcome,
  action: TAudienceBulkAction,
  actorProfileId: string
) {
  const changed = members.filter((member) => outcome.changedIds.includes(member.id));

  for (const member of changed) {
    const memberRef = { id: member.id, profileId: member.profileId, email: member.email, roleId: ROLE.STUDENT };

    if (action === 'delete') {
      await emitOrganizationMemberWebhookEvent('organization.member.removed', orgId, memberRef, actorProfileId);

      continue;
    }

    await emitOrganizationMemberUpdatedWebhookEvent(
      orgId,
      { ...memberRef, status: outcome.appliedStatus ?? null },
      { status: { from: member.status, to: outcome.appliedStatus ?? null } },
      actorProfileId
    );
  }
}

/**
 * Runs a queued action in chunks, each its own transaction, folding the
 * per-chunk results into one outcome.
 *
 * A chunk that throws is recorded against its members rather than aborting the
 * run: across 12,000 learners, failing the whole job over one bad chunk would
 * leave the admin unable to tell what happened to the rest.
 */
export async function runQueuedAudienceBulkAction(payload: {
  organizationId: string;
  actorProfileId: string;
  action: TAudienceBulkAction;
  memberIds: number[];
  reason?: string;
  filterSnapshot?: Record<string, unknown>;
  chunkSize: number;
}): Promise<BulkApplyOutcome> {
  const { organizationId, actorProfileId, action, memberIds, reason, filterSnapshot, chunkSize } = payload;

  let succeeded = 0;
  const failed: { memberId: number; reason: string }[] = [];
  const changedIds: number[] = [];
  const assertSeats = (tx: DbOrTxClient, candidates: StudentSeatCandidate[]) =>
    checkStudentCapacity(organizationId, candidates, tx);

  for (let index = 0; index < memberIds.length; index += chunkSize) {
    const chunk = memberIds.slice(index, index + chunkSize);

    try {
      const outcome = await applyAudienceBulkActionToMembers(
        organizationId,
        chunk,
        { action, reason, filterSnapshot },
        actorProfileId,
        { assertSeats }
      );

      succeeded += outcome.succeeded;
      failed.push(...outcome.failed);
      changedIds.push(...outcome.changedIds);
    } catch (error) {
      console.error('runQueuedAudienceBulkAction chunk failed:', error);
      const reasonCode =
        error instanceof AudienceBulkError || error instanceof StudentCapacityError ? error.code : 'CHUNK_FAILED';

      for (const memberId of chunk) {
        failed.push({ memberId, reason: reasonCode });
      }
    }
  }

  return { requested: memberIds.length, succeeded, failed, changedIds };
}

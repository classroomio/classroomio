import type { DbOrTxClient } from '../drizzle';
import type { TCourseCompletionRecord } from '../types';
import type { StudentSeatCandidate } from '../queries/limits';

export interface TInviteEnrollmentParams {
  courseIds: string[];
  cohortIds: string[];
  pathIds: string[];
  organizationId: string;
  profileId: string;
  email: string;
  roleId: number;
  grantedByProfileId?: string;
  migrationCourseIds?: string[];
  assertCapacity?: (organizationId: string, additional: number, tx: DbOrTxClient) => Promise<unknown>;
  ensureCompliance?: (courseIds: string[], profileIds: string[], tx: DbOrTxClient) => Promise<unknown>;
}

export interface TInviteEnrollmentResult {
  enrolledCount: number;
  skippedPathOnlyCourseIds: string[];
  enrolledPathIds: string[];
  complianceRecords: TCourseCompletionRecord[];
}

/**
 * Invite enrollment lives in `@cio/core` (it composes course, cohort and path
 * services), which `@cio/db` cannot import. The API registers it at startup;
 * the SSO/token-auth hooks call it inside their acceptance transaction.
 */
export interface InviteEnrollmentHandler {
  /** Enrolls the accepter into the invite's courses, cohorts and paths. */
  enroll: (tx: DbOrTxClient, params: TInviteEnrollmentParams) => Promise<TInviteEnrollmentResult>;
  /** Throws when the org has no room for the people in `request` who are new to the account's learners. */
  assertStudentCapacity: (
    organizationId: string,
    request: number | StudentSeatCandidate[],
    tx: DbOrTxClient
  ) => Promise<unknown>;
  /** Announces compliance records `enroll` created, once the transaction that created them has committed. */
  announceComplianceRecords: (records: TCourseCompletionRecord[]) => Promise<void>;
}

let inviteEnrollmentHandler: InviteEnrollmentHandler | null = null;

/** Registers the invite enrollment handler. Called once at API startup. */
export function setInviteEnrollmentHandler(handler: InviteEnrollmentHandler): void {
  inviteEnrollmentHandler = handler;
}

/** Returns the registered handler, or null when none was registered in this process. */
export function getInviteEnrollmentHandler(): InviteEnrollmentHandler | null {
  return inviteEnrollmentHandler;
}

import { recordOrgMemberLogin } from '@cio/db/queries/tracking';

const MAX_TRACKED_MEMBERS = 100_000;

const recordedMembers = new Set<string>();
let recordedDay = '';

/** Clears the per-day guard. Exposed for tests. */
export function resetOrgLoginGuard() {
  recordedMembers.clear();
  recordedDay = '';
}

/**
 * Records a member's daily login in an organization without delaying the caller.
 * Each (organization, member) pair reaches the database at most once per UTC day per process; failures are logged.
 */
export function trackOrgLogin(organizationId: string, profileId: string): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== recordedDay || recordedMembers.size >= MAX_TRACKED_MEMBERS) {
    recordedMembers.clear();
    recordedDay = today;
  }

  const memberKey = `${organizationId}:${profileId}`;
  if (recordedMembers.has(memberKey)) return Promise.resolve();

  recordedMembers.add(memberKey);

  return recordOrgMemberLogin(organizationId, profileId).then(
    () => undefined,
    (error) => {
      recordedMembers.delete(memberKey);
      console.error('trackOrgLogin error:', error);
    }
  );
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  lockLearningPathMemberSources: vi.fn(),
  lockOrgLearningPathMembers: vi.fn(),
  addMemberSource: vi.fn(),
  enrollMember: vi.fn(),
  enrollRuleMember: vi.fn(),
  isRuleTargetProfile: vi.fn(),
  listRuleMemberProfileIdsMissingCompliance: vi.fn(),
  enrollBulkMember: vi.fn(),
  initializeMemberCourseProgress: vi.fn(),
  ensureLearningPathCourseGrants: vi.fn(),
  listLearningPathCourses: vi.fn(),
  getLearningPathById: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  getEnrollmentRule: vi.fn(),
  listLiveEnrollmentRules: vi.fn(),
  listRemovedEnrollmentRulesWithLiveSources: vi.fn(),
  listRuleMembers: vi.fn(),
  listRuleMembersToRevoke: vi.fn(),
  listRuleProfilesToEnroll: vi.fn(),
  countLiveMemberSources: vi.fn(),
  removeMember: vi.fn(),
  revokeLearningPathGrants: vi.fn(),
  revokeRuleMemberSource: vi.fn(),
  getLinkedCourseIdsInPath: vi.fn(),
  createOrganizationMember: vi.fn(),
  getOrganizationMemberIdByOrgAndProfile: vi.fn(),
  getUserOrgRolesMap: vi.fn(),
  getOrganizationById: vi.fn(),
  assertBulkStudentCapacity: vi.fn(),
  ensureBulkComplianceRecords: vi.fn(),
  syncLearningPathMembersProgress: vi.fn()
}));

const transactionClient = { id: 'test-transaction-client' };

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: mocks.transaction }
}));

vi.mock('@cio/db/queries/limits', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/db/queries/limits')>();

  return { ...actual, lockAccountRoot: vi.fn().mockResolvedValue('org-1') };
});

vi.mock('@cio/db/queries/learning-path', () => ({
  addMemberSource: mocks.addMemberSource,
  countLiveMemberSources: mocks.countLiveMemberSources,
  enrollBulkMember: mocks.enrollBulkMember,
  enrollMember: mocks.enrollMember,
  enrollRuleMember: mocks.enrollRuleMember,
  isRuleTargetProfile: mocks.isRuleTargetProfile,
  listRuleMemberProfileIdsMissingCompliance: mocks.listRuleMemberProfileIdsMissingCompliance,
  ensureLearningPathCourseGrants: mocks.ensureLearningPathCourseGrants,
  getLinkedCourseIdsInPath: mocks.getLinkedCourseIdsInPath,
  getEnrollmentRule: mocks.getEnrollmentRule,
  getLearningPathById: mocks.getLearningPathById,
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  initializeMemberCourseProgress: mocks.initializeMemberCourseProgress,
  listLearningPathCourses: mocks.listLearningPathCourses,
  listLiveEnrollmentRules: mocks.listLiveEnrollmentRules,
  listRemovedEnrollmentRulesWithLiveSources: mocks.listRemovedEnrollmentRulesWithLiveSources,
  listRuleMembers: mocks.listRuleMembers,
  listRuleMembersToRevoke: mocks.listRuleMembersToRevoke,
  listRuleProfilesToEnroll: mocks.listRuleProfilesToEnroll,
  lockLearningPathMemberSources: mocks.lockLearningPathMemberSources,
  lockOrgLearningPathMembers: mocks.lockOrgLearningPathMembers,
  removeMember: mocks.removeMember,
  revokeLearningPathGrants: mocks.revokeLearningPathGrants,
  revokeRuleMemberSource: mocks.revokeRuleMemberSource
}));

vi.mock('@cio/db/queries/organization', () => ({
  createOrganizationMember: mocks.createOrganizationMember,
  getOrganizationById: mocks.getOrganizationById,
  getOrganizationMemberIdByOrgAndProfile: mocks.getOrganizationMemberIdByOrgAndProfile,
  getUserOrgRolesMap: mocks.getUserOrgRolesMap
}));

vi.mock('@cio/core/services/learning-path/bulk-enroll', () => ({
  assertBulkStudentCapacity: mocks.assertBulkStudentCapacity,
  ensureBulkComplianceRecords: mocks.ensureBulkComplianceRecords
}));

vi.mock('@cio/core/services/learning-path/template-email', () => ({
  enqueueWorkerTemplateEmail: vi.fn().mockResolvedValue(true)
}));

vi.mock('@cio/core/services/learning-path/progress-sync', () => ({
  syncLearningPathMembersProgress: mocks.syncLearningPathMembersProgress
}));

vi.mock('@cio/email', () => ({
  buildEmailBranding: vi.fn().mockReturnValue({}),
  buildEmailFromName: vi.fn().mockReturnValue('Test')
}));

import {
  revokeRemovedEnrollmentRule,
  syncEnrollmentRule,
  syncEnrollmentRules
} from '@cio/core/services/learning-path/enrollment-rules';

const PATH_ID = 'path-1';
const RULE_ID = 'rule-1';
const rule = {
  id: RULE_ID,
  learningPathId: PATH_ID,
  kind: 'ALL_LEARNERS',
  cohortId: null,
  organizationId: 'org-1',
  sequentialUnlock: false,
  sendWelcomeEmail: false
};
const path = { id: PATH_ID, organizationId: 'org-1', sequentialUnlock: false, name: 'Path' };

describe('enrollment rule concurrency guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback(transactionClient)
    );
    mocks.lockLearningPathMemberSources.mockResolvedValue(undefined);
    mocks.isRuleTargetProfile.mockResolvedValue(false);
    mocks.listRuleMemberProfileIdsMissingCompliance.mockResolvedValue([]);
    mocks.getLinkedCourseIdsInPath.mockResolvedValue([]);
    mocks.enrollRuleMember.mockResolvedValue({ id: 'm-1', roleId: ROLE.STUDENT });
    mocks.getLearningPathById.mockResolvedValue(path);
    mocks.getOrganizationById.mockResolvedValue({ id: 'org-1', name: 'Org' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('locks the member before revoking a rule source, so a direct enrolment cannot be erased by a stale count', async () => {
    mocks.listRuleMembers.mockResolvedValue([{ memberId: 'm-1', profileId: 'p-1' }]);
    mocks.countLiveMemberSources.mockResolvedValue(1);

    await revokeRemovedEnrollmentRule({ id: RULE_ID, learningPathId: PATH_ID });

    expect(mocks.lockLearningPathMemberSources).toHaveBeenCalledWith(PATH_ID, 'p-1', transactionClient);
    const lockOrder = mocks.lockLearningPathMemberSources.mock.invocationCallOrder[0];
    const revokeOrder = mocks.revokeRuleMemberSource.mock.invocationCallOrder[0];

    expect(lockOrder).toBeLessThan(revokeOrder);
    expect(mocks.removeMember).not.toHaveBeenCalled();
  });

  it('removes the member and revokes grants when the rule was their only way in', async () => {
    mocks.listRuleMembers.mockResolvedValue([{ memberId: 'm-1', profileId: 'p-1' }]);
    mocks.countLiveMemberSources.mockResolvedValue(0);

    const result = await revokeRemovedEnrollmentRule({ id: RULE_ID, learningPathId: PATH_ID });

    expect(result).toMatchObject({ revoked: 1, removed: 1, failed: 0 });
    expect(mocks.removeMember).toHaveBeenCalledWith('m-1', transactionClient);
    expect(mocks.revokeLearningPathGrants).toHaveBeenCalledWith(PATH_ID, 'p-1', transactionClient);
  });

  it('attempts every member, then throws when any revocation failed so the job is retried', async () => {
    mocks.listRuleMembers.mockResolvedValue([
      { memberId: 'm-1', profileId: 'p-1' },
      { memberId: 'm-2', profileId: 'p-2' }
    ]);
    mocks.revokeRuleMemberSource.mockRejectedValueOnce(new Error('db blip'));
    mocks.countLiveMemberSources.mockResolvedValue(1);

    await expect(revokeRemovedEnrollmentRule({ id: RULE_ID, learningPathId: PATH_ID })).rejects.toThrow(
      'Failed to revoke enrollment rule rule-1 from 1 member(s)'
    );
    expect(mocks.revokeRuleMemberSource).toHaveBeenCalledTimes(2);
  });

  it('stops enrolling and counts no failure when the rule is removed mid-sync', async () => {
    mocks.getEnrollmentRule.mockResolvedValue(rule);
    mocks.listRuleProfilesToEnroll.mockResolvedValue([{ profileId: 'p-1', email: 'a@test.com' }]);
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);
    mocks.enrollRuleMember.mockResolvedValue({ id: 'm-1', roleId: ROLE.STUDENT });
    mocks.addMemberSource.mockResolvedValue(false);

    const result = await syncEnrollmentRule(rule as never);

    expect(result).toEqual({ enrolled: 0, revoked: 0, removed: 0, failed: 0 });
    expect(mocks.lockLearningPathMemberSources).toHaveBeenCalledWith(PATH_ID, 'p-1', transactionClient);
    expect(mocks.listRuleMembersToRevoke).not.toHaveBeenCalled();
    expect(mocks.createOrganizationMember).not.toHaveBeenCalled();
  });

  it('reconciles removed rules with live sources on an unfiltered sweep only', async () => {
    mocks.listLiveEnrollmentRules.mockResolvedValue([]);
    mocks.listRemovedEnrollmentRulesWithLiveSources.mockResolvedValue([{ id: RULE_ID, learningPathId: PATH_ID }]);
    mocks.listRuleMembers.mockResolvedValue([]);

    await syncEnrollmentRules({ learningPathId: PATH_ID });
    expect(mocks.listRemovedEnrollmentRulesWithLiveSources).not.toHaveBeenCalled();

    await syncEnrollmentRules();
    expect(mocks.listRemovedEnrollmentRulesWithLiveSources).toHaveBeenCalledTimes(1);
    expect(mocks.listRuleMembers).toHaveBeenCalledWith(RULE_ID, expect.anything());
  });

  it('skips a target promoted to tutor after selection instead of demoting them back to student', async () => {
    mocks.getEnrollmentRule.mockResolvedValue(rule);
    mocks.listRuleProfilesToEnroll
      .mockResolvedValueOnce([{ profileId: 'p-1', email: 'a@test.com' }])
      .mockResolvedValue([]);
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);
    mocks.enrollRuleMember.mockResolvedValue(null);
    mocks.listRuleMembersToRevoke.mockResolvedValue([]);

    const result = await syncEnrollmentRule(rule as never);

    expect(result).toEqual({ enrolled: 0, revoked: 0, removed: 0, failed: 0 });
    expect(mocks.addMemberSource).not.toHaveBeenCalled();
    expect(mocks.ensureBulkComplianceRecords).not.toHaveBeenCalled();
  });

  it('keeps the source of a leaver who is a rule target again by the time the lock is taken', async () => {
    mocks.getEnrollmentRule.mockResolvedValue(rule);
    mocks.listRuleProfilesToEnroll.mockResolvedValue([]);
    mocks.listRuleMembersToRevoke.mockResolvedValue([{ memberId: 'm-1', profileId: 'p-1' }]);
    mocks.isRuleTargetProfile.mockResolvedValue(true);

    const result = await syncEnrollmentRule(rule as never);

    expect(result).toEqual({ enrolled: 0, revoked: 0, removed: 0, failed: 0 });
    expect(mocks.isRuleTargetProfile).toHaveBeenCalledWith(rule, 'p-1', transactionClient);
    expect(mocks.revokeRuleMemberSource).not.toHaveBeenCalled();
    expect(mocks.removeMember).not.toHaveBeenCalled();
  });

  it('retries a failed compliance backfill on a later sync for members missing records', async () => {
    mocks.getEnrollmentRule.mockResolvedValue(rule);
    mocks.listRuleProfilesToEnroll.mockResolvedValue([]);
    mocks.listRuleMembersToRevoke.mockResolvedValue([]);
    mocks.listRuleMemberProfileIdsMissingCompliance.mockResolvedValue(['p-9']);
    mocks.getLinkedCourseIdsInPath.mockResolvedValue(['c-comp-1']);
    mocks.ensureBulkComplianceRecords.mockRejectedValueOnce(new Error('compliance store unavailable'));

    const failedResult = await syncEnrollmentRule(rule as never);

    expect(failedResult).toMatchObject({ enrolled: 0, failed: 1 });
    expect(mocks.ensureBulkComplianceRecords).toHaveBeenCalledWith(['c-comp-1'], ['p-9']);

    const retriedResult = await syncEnrollmentRule(rule as never);

    expect(retriedResult).toMatchObject({ enrolled: 0, failed: 0 });
    expect(mocks.ensureBulkComplianceRecords).toHaveBeenCalledTimes(2);
    expect(mocks.ensureBulkComplianceRecords).toHaveBeenLastCalledWith(['c-comp-1'], ['p-9']);
  });
});

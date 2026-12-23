import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  resolveLearningPath: vi.fn(),
  assertCanManageLearningPath: vi.fn(),
  getMemberById: vi.fn(),
  removeMember: vi.fn(),
  revokeLearningPathGrants: vi.fn(),
  listLiveMemberSources: vi.fn(),
  lockLearningPathMemberSources: vi.fn(),
  lockOrgLearningPathMembers: vi.fn(),
  getPathMemberDetail: vi.fn()
}));

const transactionClient = { id: 'test-transaction-client' };

vi.mock('@cio/db/drizzle', () => ({
  db: {
    transaction: mocks.transaction
  }
}));

vi.mock('@api/services/learning-path/learning-path', () => ({
  resolveLearningPath: mocks.resolveLearningPath,
  assertCanManageLearningPath: mocks.assertCanManageLearningPath
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  getMemberById: mocks.getMemberById,
  removeMember: mocks.removeMember,
  revokeLearningPathGrants: mocks.revokeLearningPathGrants,
  listLiveMemberSources: mocks.listLiveMemberSources,
  lockLearningPathMemberSources: mocks.lockLearningPathMemberSources,
  lockOrgLearningPathMembers: mocks.lockOrgLearningPathMembers,
  getPathMemberDetail: mocks.getPathMemberDetail
}));

import { getPathMemberDetailService, removePathMemberService } from '../member-management';

const ORG_ID = '11111111-1111-1111-1111-111111111111';
const PATH_ID = '22222222-2222-2222-2222-222222222222';
const ORG_ROLES = { [ORG_ID]: ROLE.ADMIN };

describe('removePathMemberService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback(transactionClient)
    );
    mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: ORG_ID });
    mocks.assertCanManageLearningPath.mockResolvedValue(undefined);
    mocks.listLiveMemberSources.mockResolvedValue(new Map());
    mocks.lockLearningPathMemberSources.mockResolvedValue(undefined);
  });

  it('soft-removes the member and revokes their path grants in one transaction', async () => {
    const member = { id: 'member-1', learningPathId: PATH_ID, profileId: 'profile-1', removedAt: null };
    const removed = { ...member, removedAt: new Date().toISOString() };
    mocks.getMemberById.mockResolvedValue(member);
    mocks.removeMember.mockResolvedValue(removed);
    mocks.revokeLearningPathGrants.mockResolvedValue(undefined);

    const result = await removePathMemberService(PATH_ID, 'member-1', 'admin-1', ORG_ROLES);

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.removeMember).toHaveBeenCalledWith('member-1', transactionClient);
    expect(mocks.revokeLearningPathGrants).toHaveBeenCalledWith(PATH_ID, 'profile-1', transactionClient);
    expect(result).toEqual(removed);
  });

  it('rejects a non-admin removing a tutor without writing anything', async () => {
    mocks.getMemberById.mockResolvedValue({
      id: 'member-5',
      learningPathId: PATH_ID,
      profileId: 'profile-5',
      roleId: ROLE.TUTOR,
      removedAt: null
    });

    await expect(
      removePathMemberService(PATH_ID, 'member-5', 'tutor-1', { [ORG_ID]: ROLE.TUTOR })
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(mocks.removeMember).not.toHaveBeenCalled();
    expect(mocks.revokeLearningPathGrants).not.toHaveBeenCalled();
  });

  it('skips grant revocation for email-only members without a profile', async () => {
    const member = { id: 'member-2', learningPathId: PATH_ID, profileId: null, removedAt: null };
    mocks.getMemberById.mockResolvedValue(member);
    mocks.removeMember.mockResolvedValue({ ...member, removedAt: new Date().toISOString() });

    await removePathMemberService(PATH_ID, 'member-2', 'admin-1', ORG_ROLES);

    expect(mocks.removeMember).toHaveBeenCalledWith('member-2', transactionClient);
    expect(mocks.revokeLearningPathGrants).not.toHaveBeenCalled();
  });

  it('rejects members from another path without writing anything', async () => {
    mocks.getMemberById.mockResolvedValue({
      id: 'member-3',
      learningPathId: 'other-path',
      profileId: 'profile-3',
      removedAt: null
    });

    await expect(removePathMemberService(PATH_ID, 'member-3', 'admin-1', ORG_ROLES)).rejects.toMatchObject({
      code: ErrorCodes.LEARNING_PATH_MEMBER_NOT_FOUND,
      statusCode: 404
    });

    expect(mocks.removeMember).not.toHaveBeenCalled();
    expect(mocks.revokeLearningPathGrants).not.toHaveBeenCalled();
  });

  it('surfaces grant-revocation failures instead of a partial removal', async () => {
    // Both writes share one transaction: with a real database the throw below
    // rolls back the member soft-remove too, so callers never observe a
    // member without grants or grants without a member.
    const member = { id: 'member-4', learningPathId: PATH_ID, profileId: 'profile-4', removedAt: null };
    mocks.getMemberById.mockResolvedValue(member);
    mocks.removeMember.mockResolvedValue({ ...member, removedAt: new Date().toISOString() });
    mocks.revokeLearningPathGrants.mockRejectedValue(new Error('grant store unavailable'));

    await expect(removePathMemberService(PATH_ID, 'member-4', 'admin-1', ORG_ROLES)).rejects.toMatchObject({
      code: ErrorCodes.INTERNAL_ERROR,
      statusCode: 500
    });

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.removeMember).toHaveBeenCalledWith('member-4', transactionClient);
    expect(mocks.revokeLearningPathGrants).toHaveBeenCalledWith(PATH_ID, 'profile-4', transactionClient);
  });

  it('refuses to remove someone a group enrolled, without writing anything', async () => {
    const member = { id: 'member-6', learningPathId: PATH_ID, profileId: 'profile-6', removedAt: null };
    mocks.getMemberById.mockResolvedValue(member);
    mocks.listLiveMemberSources.mockResolvedValue(
      new Map([
        [
          'member-6',
          [
            { source: 'DIRECT', ruleId: null, ruleKind: null, cohortId: null, cohortName: null },
            { source: 'RULE', ruleId: 'rule-1', ruleKind: 'COHORT', cohortId: 'cohort-1', cohortName: 'Sales' }
          ]
        ]
      ])
    );

    await expect(removePathMemberService(PATH_ID, 'member-6', 'admin-1', ORG_ROLES)).rejects.toMatchObject({
      code: ErrorCodes.LEARNING_PATH_MEMBER_ENROLLED_BY_RULE,
      statusCode: 409
    });

    expect(mocks.listLiveMemberSources).toHaveBeenCalledWith(['member-6'], transactionClient);
    expect(mocks.removeMember).not.toHaveBeenCalled();
  });
});

describe('getPathMemberDetailService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: ORG_ID });
    mocks.assertCanManageLearningPath.mockResolvedValue(undefined);
  });

  it('adds how the member was enrolled', async () => {
    const source = { source: 'RULE', ruleId: 'rule-1', ruleKind: 'COHORT', cohortId: 'cohort-1', cohortName: 'Sales' };
    mocks.getPathMemberDetail.mockResolvedValue({ member: { id: 'member-1', profileId: 'profile-1' }, courses: [] });
    mocks.listLiveMemberSources.mockResolvedValue(new Map([['member-1', [source]]]));

    const detail = await getPathMemberDetailService(PATH_ID, 'profile-1', 'admin-1', ORG_ROLES);

    expect(mocks.getPathMemberDetail).toHaveBeenCalledWith(PATH_ID, 'profile-1');
    expect(detail.member).toEqual({ id: 'member-1', profileId: 'profile-1', sources: [source] });
  });

  it('returns 404 when the person is not on the path', async () => {
    mocks.getPathMemberDetail.mockResolvedValue(null);

    await expect(getPathMemberDetailService(PATH_ID, 'profile-9', 'admin-1', ORG_ROLES)).rejects.toMatchObject({
      code: ErrorCodes.LEARNING_PATH_MEMBER_NOT_FOUND,
      statusCode: 404
    });
  });
});

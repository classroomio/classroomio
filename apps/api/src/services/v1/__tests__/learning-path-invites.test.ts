import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  resolveLearningPath: vi.fn(),
  getOrganizationMemberRoleId: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  fetchInviteLinkForResource: vi.fn(),
  getOrCreateInviteLinkForResource: vi.fn(),
  toggleInviteLinkForResource: vi.fn()
}));

vi.mock('@api/services/learning-path/learning-path', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@api/services/learning-path/learning-path')>();

  return { ...actual, resolveLearningPath: mocks.resolveLearningPath };
});

vi.mock('@cio/db/queries/learning-path', () => ({
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile
}));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationMemberRoleId: mocks.getOrganizationMemberRoleId
}));

vi.mock('@api/services/invite-link', () => ({
  fetchInviteLinkForResource: mocks.fetchInviteLinkForResource,
  getOrCreateInviteLinkForResource: mocks.getOrCreateInviteLinkForResource,
  toggleInviteLinkForResource: mocks.toggleInviteLinkForResource
}));

import {
  createPublicApiLearningPathInviteLinkService,
  getPublicApiLearningPathInviteLinkService,
  setPublicApiLearningPathInviteLinkRevokedService
} from '../learning-paths/invites';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const PATH_ID = '22222222-2222-4222-8222-222222222222';
const PARAMS = { pathId: PATH_ID };
const LINK = {
  id: '33333333-3333-4333-8333-333333333333',
  token: 'tok',
  inviteLink: 'https://app.test/invite/r/tok',
  isRevoked: false,
  joinCount: 0,
  lastUsedAt: null
};

const callAll = (actorId: string | null) => [
  getPublicApiLearningPathInviteLinkService(ORG_ID, actorId, PARAMS),
  createPublicApiLearningPathInviteLinkService(ORG_ID, actorId, PARAMS),
  setPublicApiLearningPathInviteLinkRevokedService(ORG_ID, actorId, PARAMS, { isRevoked: true })
];

function expectNoInviteLinkCalls() {
  expect(mocks.fetchInviteLinkForResource).not.toHaveBeenCalled();
  expect(mocks.getOrCreateInviteLinkForResource).not.toHaveBeenCalled();
  expect(mocks.toggleInviteLinkForResource).not.toHaveBeenCalled();
}

describe('v1 learning path invite-link services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: ORG_ID, name: 'Path' });
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.ADMIN);
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);
    mocks.fetchInviteLinkForResource.mockResolvedValue(LINK);
    mocks.getOrCreateInviteLinkForResource.mockResolvedValue(LINK);
    mocks.toggleInviteLinkForResource.mockResolvedValue({ ...LINK, isRevoked: true });
  });

  it('an org admin gets, creates and disables the link as the key creator', async () => {
    await expect(getPublicApiLearningPathInviteLinkService(ORG_ID, 'admin-1', PARAMS)).resolves.toEqual(LINK);
    await expect(createPublicApiLearningPathInviteLinkService(ORG_ID, 'admin-1', PARAMS)).resolves.toEqual(LINK);
    await expect(
      setPublicApiLearningPathInviteLinkRevokedService(ORG_ID, 'admin-1', PARAMS, { isRevoked: true })
    ).resolves.toMatchObject({ isRevoked: true });

    expect(mocks.fetchInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID);
    expect(mocks.getOrCreateInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID, 'admin-1');
    expect(mocks.toggleInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID, true, 'admin-1');
  });

  it('an assigned path tutor can manage the link', async () => {
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.TUTOR);
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', roleId: ROLE.TUTOR, removedAt: null });

    await setPublicApiLearningPathInviteLinkRevokedService(ORG_ID, 'tutor-1', PARAMS, { isRevoked: false });

    expect(mocks.toggleInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID, false, 'tutor-1');
  });

  it('a key from another organization gets 404 and touches no link', async () => {
    mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: 'other-org', name: 'Path' });

    for (const call of callAll('admin-1')) {
      await expect(call).rejects.toMatchObject({ code: ErrorCodes.LEARNING_PATH_NOT_FOUND, statusCode: 404 });
    }
    expectNoInviteLinkCalls();
  });

  it('an org tutor not assigned to the path is refused', async () => {
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.TUTOR);
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);

    for (const call of callAll('tutor-2')) {
      await expect(call).rejects.toMatchObject({ statusCode: 403 });
    }
    expectNoInviteLinkCalls();
  });

  it('a student member of the path cannot read or change the link', async () => {
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.STUDENT);
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-2', roleId: ROLE.STUDENT, removedAt: null });

    for (const call of callAll('student-1')) {
      await expect(call).rejects.toMatchObject({ statusCode: 403 });
    }
    expectNoInviteLinkCalls();
  });

  it('a creator who left the organization is refused', async () => {
    mocks.getOrganizationMemberRoleId.mockResolvedValue(null);

    for (const call of callAll('outsider-1')) {
      await expect(call).rejects.toMatchObject({ statusCode: 403 });
    }
    expectNoInviteLinkCalls();
  });

  it('requires an automation actor', async () => {
    for (const call of callAll(null)) {
      await expect(call).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED, statusCode: 401 });
    }
    expectNoInviteLinkCalls();
  });
});

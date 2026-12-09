import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLearningPathOrgId: vi.fn(),
  getInviteLinkByTarget: vi.fn(),
  rotateInviteLinkToken: vi.fn(),
  setInviteLinkRevoked: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: vi.fn() } }));

vi.mock('@cio/db/queries/learning-path', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cio/db/queries/learning-path')>()),
  getLearningPathOrgId: mocks.getLearningPathOrgId
}));

vi.mock('@cio/db/queries/invite-link', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cio/db/queries/invite-link')>()),
  getInviteLinkByTarget: mocks.getInviteLinkByTarget,
  rotateInviteLinkToken: mocks.rotateInviteLinkToken,
  setInviteLinkRevoked: mocks.setInviteLinkRevoked
}));

import { toggleInviteLinkForResource } from '../invite-link';

const PATH_ID = 'path-1';
const link = { id: 'link-1', token: 'token-1', isRevoked: false, joinCount: 0, lastUsedAt: null };

describe('learning path share link rotation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLearningPathOrgId.mockResolvedValue('org-1');
    mocks.rotateInviteLinkToken.mockResolvedValue({ ...link, token: 'token-2', isRevoked: false });
    mocks.setInviteLinkRevoked.mockResolvedValue({ ...link, isRevoked: true });
  });

  it('returns an active link unchanged when asked to enable it', async () => {
    mocks.getInviteLinkByTarget.mockResolvedValue(link);

    const result = await toggleInviteLinkForResource('LEARNING_PATH', PATH_ID, false, 'admin-1');

    expect(mocks.rotateInviteLinkToken).not.toHaveBeenCalled();
    expect(result.isRevoked).toBe(false);
    expect(result.token).toBe('token-1');
  });

  it('issues a new token when a disabled link is enabled again', async () => {
    mocks.getInviteLinkByTarget.mockResolvedValue({ ...link, isRevoked: true });

    const result = await toggleInviteLinkForResource('LEARNING_PATH', PATH_ID, false, 'admin-1');

    expect(mocks.rotateInviteLinkToken).toHaveBeenCalledTimes(1);
    expect(result.token).toBe('token-2');
  });

  it('disables the link without rotating it', async () => {
    mocks.getInviteLinkByTarget.mockResolvedValue(link);

    await toggleInviteLinkForResource('LEARNING_PATH', PATH_ID, true, 'admin-1');

    expect(mocks.rotateInviteLinkToken).not.toHaveBeenCalled();
    expect(mocks.setInviteLinkRevoked).toHaveBeenCalled();
  });
});

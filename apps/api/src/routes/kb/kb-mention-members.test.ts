import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { ROLE } from '@cio/utils/constants';

const commentMocks = vi.hoisted(() => ({ listKbMentionMembersService: vi.fn() }));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (context: Context, next: Next) => {
    const roleId = Number(context.req.header('x-test-role'));
    const orgId = context.req.header('cio-org-id')!;
    context.set('user', { id: 'profile-1' });
    context.set('orgRoles', Number.isNaN(roleId) ? {} : { [orgId]: roleId });
    await next();
  }
}));
vi.mock('@api/services/kb/comments', () => commentMocks);

import { kbRouter } from './kb';

const orgId = 'org-1';

function mentionMembersRequest(roleId?: number) {
  const headers: Record<string, string> = { 'cio-org-id': orgId };

  if (roleId !== undefined) {
    headers['x-test-role'] = roleId.toString();
  }

  return kbRouter.request('/mention-members', { headers });
}

describe('GET /kb/mention-members', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    commentMocks.listKbMentionMembersService.mockResolvedValue([
      { profileId: 'profile-2', name: 'Elon Gates', avatarUrl: null }
    ]);
  });

  it.each([
    ['tutor', ROLE.TUTOR],
    ['admin', ROLE.ADMIN]
  ])('lets a %s read the mention list', async (_label, roleId) => {
    const response = await mentionMembersRequest(roleId);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: [{ profileId: 'profile-2', name: 'Elon Gates', avatarUrl: null }]
    });
    expect(commentMocks.listKbMentionMembersService).toHaveBeenCalledWith(orgId);
  });

  it('rejects a student', async () => {
    const response = await mentionMembersRequest(ROLE.STUDENT);

    expect(response.status).toBe(403);
    expect(commentMocks.listKbMentionMembersService).not.toHaveBeenCalled();
  });

  it('rejects a user of another organization', async () => {
    const response = await mentionMembersRequest();

    expect(response.status).toBe(403);
    expect(commentMocks.listKbMentionMembersService).not.toHaveBeenCalled();
  });
});

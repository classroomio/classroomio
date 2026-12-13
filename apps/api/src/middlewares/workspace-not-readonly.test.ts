import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const mocks = vi.hoisted(() => ({ isOrganizationReadOnly: vi.fn() }));
vi.mock('@cio/db/queries/account', () => ({ isOrganizationReadOnly: mocks.isOrganizationReadOnly }));

import { workspaceNotReadOnlyMiddleware } from '@api/middlewares/workspace-not-readonly';

const ORG_ID = '11111111-1111-4111-8111-111111111111';

function buildApp(orgRoles: Record<string, number>) {
  return new Hono()
    .use('*', async (c, next) => {
      c.set('orgRoles' as never, orgRoles as never);
      await next();
    })
    .use('*', workspaceNotReadOnlyMiddleware)
    .all('*', (c) => c.json({ ok: true }));
}

const post = (app: Hono) => app.request('/course', { method: 'POST', headers: { 'cio-org-id': ORG_ID } });

describe('workspaceNotReadOnlyMiddleware', () => {
  beforeEach(() => {
    mocks.isOrganizationReadOnly.mockReset().mockResolvedValue(false);
  });

  it('rejects a write in a read-only workspace the caller belongs to', async () => {
    mocks.isOrganizationReadOnly.mockResolvedValue(true);

    const response = await post(buildApp({ [ORG_ID]: 1 }));

    expect(response.status).toBe(403);
  });

  it('lets a write through in an unmarked workspace', async () => {
    const response = await post(buildApp({ [ORG_ID]: 1 }));

    expect(response.status).toBe(200);
  });

  it('lets reads through without a lookup', async () => {
    mocks.isOrganizationReadOnly.mockResolvedValue(true);

    const response = await buildApp({ [ORG_ID]: 1 }).request('/course', { headers: { 'cio-org-id': ORG_ID } });

    expect(response.status).toBe(200);
    expect(mocks.isOrganizationReadOnly).not.toHaveBeenCalled();
  });

  it('rejects the write when the lookup fails', async () => {
    mocks.isOrganizationReadOnly.mockRejectedValue(new Error('db down'));

    const response = await post(buildApp({ [ORG_ID]: 1 }));

    expect(response.status).toBe(500);
  });
});

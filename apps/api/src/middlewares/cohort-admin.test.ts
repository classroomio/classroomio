import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Hono } from '@api/utils/hono';
import { ROLE } from '@cio/utils/constants';
import type { Context, Next } from 'hono';

import { cohortAdminMiddleware } from './cohort-admin';

const mocks = vi.hoisted(() => ({
  getCohortMemberRole: vi.fn(),
  isOrgAdminByCohortId: vi.fn()
}));

vi.mock('@cio/db/queries/cohort', () => ({
  getCohortMemberRole: mocks.getCohortMemberRole,
  isOrgAdminByCohortId: mocks.isOrgAdminByCohortId
}));

const COHORT_ID = '9a1c3e5f-2b4d-4f6a-8c0e-1d3f5a7b9c2e';

function buildApp(user: { id: string } | null) {
  const setUser = async (c: Context, next: Next) => {
    c.set('user', user);
    await next();
  };

  return new Hono()
    .use(setUser)
    .put('/cohort/:cohortId', cohortAdminMiddleware, (c) => c.json({ success: true }))
    .delete('/cohort/:cohortId', cohortAdminMiddleware, (c) => c.json({ success: true }));
}

describe('cohortAdminMiddleware', () => {
  beforeEach(() => {
    mocks.getCohortMemberRole.mockReset();
    mocks.isOrgAdminByCohortId.mockReset();
  });

  it.each(['put', 'delete'] as const)('rejects a cohort tutor on %s', async (method) => {
    mocks.getCohortMemberRole.mockResolvedValue(ROLE.TUTOR);
    mocks.isOrgAdminByCohortId.mockResolvedValue(false);

    const res = await buildApp({ id: 'user-1' }).request(`/cohort/${COHORT_ID}`, { method });

    expect(res.status).toBe(403);
  });

  it('rejects a cohort student', async () => {
    mocks.getCohortMemberRole.mockResolvedValue(ROLE.STUDENT);
    mocks.isOrgAdminByCohortId.mockResolvedValue(false);

    const res = await buildApp({ id: 'user-1' }).request(`/cohort/${COHORT_ID}`, { method: 'put' });

    expect(res.status).toBe(403);
  });

  it('rejects a user who is not in the cohort and not an org admin', async () => {
    mocks.getCohortMemberRole.mockResolvedValue(null);
    mocks.isOrgAdminByCohortId.mockResolvedValue(false);

    const res = await buildApp({ id: 'user-1' }).request(`/cohort/${COHORT_ID}`, { method: 'delete' });

    expect(res.status).toBe(403);
  });

  it.each(['put', 'delete'] as const)('accepts a cohort admin on %s', async (method) => {
    mocks.getCohortMemberRole.mockResolvedValue(ROLE.ADMIN);
    mocks.isOrgAdminByCohortId.mockResolvedValue(false);

    const res = await buildApp({ id: 'user-1' }).request(`/cohort/${COHORT_ID}`, { method });

    expect(res.status).toBe(200);
  });

  it('accepts an organization admin who is a cohort tutor', async () => {
    mocks.getCohortMemberRole.mockResolvedValue(ROLE.TUTOR);
    mocks.isOrgAdminByCohortId.mockResolvedValue(true);

    const res = await buildApp({ id: 'user-1' }).request(`/cohort/${COHORT_ID}`, { method: 'put' });

    expect(res.status).toBe(200);
  });

  it('rejects an unauthenticated caller', async () => {
    const res = await buildApp(null).request(`/cohort/${COHORT_ID}`, { method: 'put' });

    expect(res.status).toBe(401);
  });
});

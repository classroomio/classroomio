import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const mocks = vi.hoisted(() => ({
  getStudentLockTargetById: vi.fn(),
  getStudentLockTargetByCohortId: vi.fn(),
  getLearningPathById: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  isCohortMember: vi.fn(),
  isOrgAdminByCohortId: vi.fn()
}));

vi.mock('@cio/db/queries/account', () => ({
  getStudentLockTargetById: mocks.getStudentLockTargetById,
  getStudentLockTargetByCohortId: mocks.getStudentLockTargetByCohortId,
  getStudentLockTargetByCourseId: vi.fn(),
  getStudentLockTargetByCourseSlug: vi.fn(),
  getStudentLockTargetBySiteName: vi.fn()
}));
vi.mock('@cio/db/queries/learning-path', () => ({
  getLearningPathById: mocks.getLearningPathById,
  getLearningPathByPublicId: vi.fn(),
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile
}));
vi.mock('@cio/db/queries/cohort', () => ({
  isCohortMember: mocks.isCohortMember,
  isOrgAdminByCohortId: mocks.isOrgAdminByCohortId
}));

import { clearStudentLockTargetCache } from '@api/services/account/student-lock';
import { cohortMemberMiddleware } from '@api/middlewares/cohort-member';
import { learningPathMemberMiddleware } from '@api/middlewares/learning-path-member';
import { ROLE } from '@cio/utils/constants';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const PATH_ID = '22222222-2222-4222-8222-222222222222';
const COHORT_ID = '33333333-3333-4333-8333-333333333333';
const PAST = '2020-01-01T00:00:00.000Z';

function buildApp(orgRoles: Record<string, number>) {
  return new Hono()
    .use('*', async (c, next) => {
      c.set('user' as never, { id: 'user-1' } as never);
      c.set('orgRoles' as never, orgRoles as never);
      await next();
    })
    .get('/learning-path/:pathId/journey', learningPathMemberMiddleware, (c) => c.json({ ok: true }))
    .get('/cohort/:cohortId', cohortMemberMiddleware, (c) => c.json({ ok: true }));
}

describe('student lock on membership middlewares', () => {
  beforeEach(() => {
    clearStudentLockTargetCache();
    vi.clearAllMocks();
    mocks.getLearningPathById.mockResolvedValue({ id: PATH_ID, organizationId: ORG_ID });
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', roleId: ROLE.STUDENT });
    mocks.getStudentLockTargetById.mockResolvedValue({ id: ORG_ID, studentLockAt: PAST });
    mocks.getStudentLockTargetByCohortId.mockResolvedValue({ id: ORG_ID, studentLockAt: PAST });
    mocks.isCohortMember.mockResolvedValue(true);
    mocks.isOrgAdminByCohortId.mockResolvedValue(false);
  });

  it('blocks a learner of a locked academy on a learning path without the academy header', async () => {
    const response = await buildApp({ [ORG_ID]: ROLE.STUDENT }).request(`/learning-path/${PATH_ID}/journey`);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_STUDENT_LOCKED' });
  });

  it('blocks a learner of a locked academy on a cohort without the academy header', async () => {
    const response = await buildApp({ [ORG_ID]: ROLE.STUDENT }).request(`/cohort/${COHORT_ID}`);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_STUDENT_LOCKED' });
  });

  it('lets an admin of the locked academy through on both', async () => {
    mocks.isOrgAdminByCohortId.mockResolvedValue(true);
    const app = buildApp({ [ORG_ID]: ROLE.ADMIN });

    expect((await app.request(`/learning-path/${PATH_ID}/journey`)).status).toBe(200);
    expect((await app.request(`/cohort/${COHORT_ID}`)).status).toBe(200);
  });
});

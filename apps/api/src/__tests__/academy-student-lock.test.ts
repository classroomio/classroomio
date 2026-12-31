import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

vi.mock('@cio/db/queries/account', () => ({
  getStudentLockTargetByCourseId: vi.fn(),
  getStudentLockTargetByCourseSlug: vi.fn(),
  getStudentLockTargetById: vi.fn(),
  getStudentLockTargetBySiteName: vi.fn()
}));

import {
  getStudentLockTargetByCourseId,
  getStudentLockTargetById,
  getStudentLockTargetBySiteName
} from '@cio/db/queries/account';
import { studentLockGate } from '@api/middlewares/student-lock';
import {
  assertStudentLockAllows,
  clearStudentLockTargetCache,
  isStudentLockActive
} from '@api/services/account/student-lock';
import { ROLE } from '@cio/utils/constants';

const CHILD_ID = '11111111-1111-4111-8111-111111111111';
const PAST = '2020-01-01T00:00:00.000Z';
const FUTURE = '2999-01-01T00:00:00.000Z';

function buildApp(orgRoles: Record<string, number>) {
  return new Hono()
    .use('*', async (c, next) => {
      c.set('orgRoles' as never, orgRoles as never);
      await next();
    })
    .use('*', studentLockGate)
    .get('/ping', (c) => c.json({ ok: true }))
    .get('/course/:courseId/lesson', (c) => c.json({ ok: true }));
}

describe('isStudentLockActive', () => {
  it('is inactive without a date or before it, active from the date on', () => {
    expect(isStudentLockActive(null)).toBe(false);
    expect(isStudentLockActive(FUTURE)).toBe(false);
    expect(isStudentLockActive(PAST)).toBe(true);
  });
});

describe('assertStudentLockAllows', () => {
  it('rejects a student and an anonymous visitor once the lock date has passed', () => {
    expect(() => assertStudentLockAllows({ id: CHILD_ID, studentLockAt: PAST }, ROLE.STUDENT)).toThrow(
      expect.objectContaining({ code: 'ORGANIZATION_STUDENT_LOCKED', statusCode: 403 })
    );
    expect(() => assertStudentLockAllows({ id: CHILD_ID, studentLockAt: PAST }, undefined)).toThrow();
  });

  it('lets admins and tutors in', () => {
    expect(() => assertStudentLockAllows({ id: CHILD_ID, studentLockAt: PAST }, ROLE.ADMIN)).not.toThrow();
    expect(() => assertStudentLockAllows({ id: CHILD_ID, studentLockAt: PAST }, ROLE.TUTOR)).not.toThrow();
  });

  it('lets everyone in before the date and for an academy that was never locked', () => {
    expect(() => assertStudentLockAllows({ id: CHILD_ID, studentLockAt: FUTURE }, ROLE.STUDENT)).not.toThrow();
    expect(() => assertStudentLockAllows({ id: CHILD_ID, studentLockAt: null }, ROLE.STUDENT)).not.toThrow();
    expect(() => assertStudentLockAllows(null, ROLE.STUDENT)).not.toThrow();
  });
});

describe('studentLockGate', () => {
  beforeEach(() => {
    clearStudentLockTargetCache();
    vi.mocked(getStudentLockTargetById).mockReset();
    vi.mocked(getStudentLockTargetBySiteName).mockReset();
  });

  it('answers 403 ORGANIZATION_STUDENT_LOCKED to a student of a locked academy', async () => {
    vi.mocked(getStudentLockTargetById).mockResolvedValue({ id: CHILD_ID, studentLockAt: PAST });

    const response = await buildApp({ [CHILD_ID]: ROLE.STUDENT }).request('/ping', {
      headers: { 'cio-org-id': CHILD_ID }
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_STUDENT_LOCKED' });
  });

  it('blocks a learner who omits the academy header on a course route of a locked academy', async () => {
    vi.mocked(getStudentLockTargetByCourseId).mockResolvedValue({ id: CHILD_ID, studentLockAt: PAST });

    const response = await buildApp({ [CHILD_ID]: ROLE.STUDENT }).request(`/course/${CHILD_ID}/lesson`);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_STUDENT_LOCKED' });
  });

  it('lets an admin of the locked academy through', async () => {
    vi.mocked(getStudentLockTargetById).mockResolvedValue({ id: CHILD_ID, studentLockAt: PAST });

    const response = await buildApp({ [CHILD_ID]: ROLE.ADMIN }).request('/ping', {
      headers: { 'cio-org-id': CHILD_ID }
    });

    expect(response.status).toBe(200);
  });

  it('lets the student in again once the lock is cleared after an upgrade', async () => {
    vi.mocked(getStudentLockTargetById).mockResolvedValue({ id: CHILD_ID, studentLockAt: null });

    const response = await buildApp({ [CHILD_ID]: ROLE.STUDENT }).request('/ping', {
      headers: { 'cio-org-id': CHILD_ID }
    });

    expect(response.status).toBe(200);
  });

  it('blocks an anonymous visitor reaching a locked academy by its site name', async () => {
    vi.mocked(getStudentLockTargetBySiteName).mockResolvedValue({ id: CHILD_ID, studentLockAt: PAST });

    const response = await buildApp({}).request('/ping?siteName=child');

    expect(response.status).toBe(403);
  });

  it('looks the academy up once for repeated requests within the cache window', async () => {
    vi.mocked(getStudentLockTargetById).mockResolvedValue({ id: CHILD_ID, studentLockAt: null });
    const app = buildApp({ [CHILD_ID]: ROLE.STUDENT });

    await app.request('/ping', { headers: { 'cio-org-id': CHILD_ID } });
    await app.request('/ping', { headers: { 'cio-org-id': CHILD_ID } });

    expect(getStudentLockTargetById).toHaveBeenCalledTimes(1);
  });

  it('skips the lookup for a header naming an academy the caller does not belong to', async () => {
    const response = await buildApp({}).request('/ping', { headers: { 'cio-org-id': CHILD_ID } });

    expect(response.status).toBe(200);
    expect(getStudentLockTargetById).not.toHaveBeenCalled();
  });
});

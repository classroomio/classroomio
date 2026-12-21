import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/account', () => ({
  clearStudentLocks: vi.fn(),
  getAccountOwner: vi.fn(),
  listAccountRootIdsWithChildren: vi.fn(),
  listChildAcademies: vi.fn(),
  setStudentLockWhereUnset: vi.fn()
}));
vi.mock('@cio/core/services/organization/effective-limits', () => ({ getEffectiveOrgLimits: vi.fn() }));
vi.mock('@cio/core/services/learning-path/template-email', () => ({ enqueueWorkerTemplateEmail: vi.fn() }));
vi.mock('@cio/core/config/dashboard-url', () => ({ getAppBaseUrl: () => 'https://app.test' }));

import {
  clearStudentLocks,
  getAccountOwner,
  listAccountRootIdsWithChildren,
  listChildAcademies,
  setStudentLockWhereUnset
} from '@cio/db/queries/account';
import { enqueueWorkerTemplateEmail } from '@cio/core/services/learning-path/template-email';
import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { reconcileAccountAcademyLocks, runOrganizationGraceCheck } from '@api/services/account/grace';

const ROOT_ID = 'root';
const NOW = new Date('2026-12-13T00:00:00.000Z');

function child(id: string, createdAt: string, studentLockAt: string | null = null) {
  return { id, name: `Academy ${id}`, siteName: id, createdAt, studentLockAt };
}

const CHILDREN_NEWEST_FIRST = [
  child('d', '2026-04-01T00:00:00Z'),
  child('c', '2026-03-01T00:00:00Z'),
  child('b', '2026-02-01T00:00:00Z'),
  child('a', '2026-01-01T00:00:00Z')
];

function mockLimit(limit: number) {
  vi.mocked(getEffectiveOrgLimits).mockResolvedValue({
    limits: { academies: { limit } }
  } as unknown as Awaited<ReturnType<typeof getEffectiveOrgLimits>>);
}

describe('reconcileAccountAcademyLocks', () => {
  beforeEach(() => {
    vi.mocked(listChildAcademies).mockResolvedValue(CHILDREN_NEWEST_FIRST);
    vi.mocked(clearStudentLocks).mockReset().mockResolvedValue([]);
    vi.mocked(setStudentLockWhereUnset)
      .mockReset()
      .mockImplementation(async (ids) => ids);
    vi.mocked(getAccountOwner)
      .mockReset()
      .mockResolvedValue({ email: 'owner@test.dev', fullname: 'Owner', orgName: 'Acme', siteName: 'acme' });
    vi.mocked(enqueueWorkerTemplateEmail).mockReset().mockResolvedValue(true);
  });

  it('locks the most recently created excess children 14 days out and emails the owner once', async () => {
    mockLimit(3);

    const result = await reconcileAccountAcademyLocks(ROOT_ID, NOW);

    expect(result.excess).toBe(2);
    expect(vi.mocked(setStudentLockWhereUnset).mock.calls[0][0]).toEqual(['d', 'c']);
    expect(vi.mocked(setStudentLockWhereUnset).mock.calls[0][1]).toEqual(new Date('2026-12-27T00:00:00.000Z'));
    expect(clearStudentLocks).toHaveBeenCalledWith(ROOT_ID, ['d', 'c']);
    expect(enqueueWorkerTemplateEmail).toHaveBeenCalledTimes(1);
    expect(vi.mocked(enqueueWorkerTemplateEmail).mock.calls[0]).toMatchObject([
      'academyStudentLock',
      {
        to: 'owner@test.dev',
        fields: { academyNames: ['Academy d', 'Academy c'], lockDate: 'December 27, 2026' }
      }
    ]);
  });

  it('never locks the parent: a single academy over a limit of one locks nothing', async () => {
    vi.mocked(listChildAcademies).mockResolvedValue([]);
    mockLimit(1);

    const result = await reconcileAccountAcademyLocks(ROOT_ID, NOW);

    expect(result.excess).toBe(0);
    expect(enqueueWorkerTemplateEmail).not.toHaveBeenCalled();
  });

  it('sends no email when every excess child already has a lock date', async () => {
    mockLimit(3);
    vi.mocked(setStudentLockWhereUnset).mockResolvedValue([]);

    const result = await reconcileAccountAcademyLocks(ROOT_ID, NOW);

    expect(result.ownerNotified).toBe(false);
    expect(enqueueWorkerTemplateEmail).not.toHaveBeenCalled();
  });

  it('emails only about the children newly marked', async () => {
    mockLimit(3);
    vi.mocked(setStudentLockWhereUnset).mockResolvedValue(['d']);

    await reconcileAccountAcademyLocks(ROOT_ID, NOW);

    expect(vi.mocked(enqueueWorkerTemplateEmail).mock.calls[0][1].fields).toMatchObject({
      academyNames: ['Academy d']
    });
  });

  it('clears every lock once the account is back within its limit', async () => {
    mockLimit(5);
    vi.mocked(clearStudentLocks).mockResolvedValue(['d', 'c']);

    const result = await reconcileAccountAcademyLocks(ROOT_ID, NOW);

    expect(result.excess).toBe(0);
    expect(clearStudentLocks).toHaveBeenCalledWith(ROOT_ID, []);
    expect(result.clearedAcademyIds).toEqual(['d', 'c']);
    expect(enqueueWorkerTemplateEmail).not.toHaveBeenCalled();
  });

  it('treats an unlimited academy limit as no excess', async () => {
    mockLimit(Number.POSITIVE_INFINITY);

    const result = await reconcileAccountAcademyLocks(ROOT_ID, NOW);

    expect(result.excess).toBe(0);
  });
});

describe('runOrganizationGraceCheck', () => {
  beforeEach(() => {
    vi.mocked(clearStudentLocks).mockReset().mockResolvedValue([]);
    vi.mocked(setStudentLockWhereUnset)
      .mockReset()
      .mockImplementation(async (ids) => ids);
    vi.mocked(getAccountOwner)
      .mockReset()
      .mockResolvedValue({ email: 'owner@test.dev', fullname: 'Owner', orgName: 'Acme', siteName: 'acme' });
    vi.mocked(enqueueWorkerTemplateEmail).mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('keeps reconciling later accounts when one account throws', async () => {
    vi.mocked(listAccountRootIdsWithChildren).mockResolvedValue(['bad', 'good']);
    vi.mocked(listChildAcademies).mockImplementation(async (rootId) => {
      if (rootId === 'bad') throw new Error('boom');
      return CHILDREN_NEWEST_FIRST;
    });
    mockLimit(5);
    vi.mocked(clearStudentLocks).mockResolvedValue(['d']);

    const result = await runOrganizationGraceCheck();

    expect(result.scanned).toBe(2);
    expect(result.marked.map((entry) => entry.rootId)).toEqual(['good']);
  });

  it('does not throw when the owner email cannot be enqueued', async () => {
    vi.mocked(listAccountRootIdsWithChildren).mockResolvedValue(['root']);
    vi.mocked(listChildAcademies).mockResolvedValue(CHILDREN_NEWEST_FIRST);
    mockLimit(3);
    vi.mocked(enqueueWorkerTemplateEmail).mockRejectedValue(new Error('queue down'));

    await expect(runOrganizationGraceCheck()).resolves.toMatchObject({ scanned: 1 });
    await expect(reconcileAccountAcademyLocks('root', NOW)).resolves.toMatchObject({
      ownerNotified: false,
      newlyLockedAcademyIds: []
    });
  });
});

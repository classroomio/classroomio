import { describe, expect, it } from 'vitest';

import { isStudentLockActive } from './student-lock-utils';

const NOW = Date.parse('2026-12-13T12:00:00.000Z');

describe('isStudentLockActive', () => {
  it('is active once the lock time has passed', () => {
    expect(isStudentLockActive({ studentLockAt: '2026-12-13T11:59:59.000Z' }, NOW)).toBe(true);
    expect(isStudentLockActive({ studentLockAt: '2026-12-13T12:00:00.000Z' }, NOW)).toBe(true);
  });

  it('is not active before the lock time', () => {
    expect(isStudentLockActive({ studentLockAt: '2026-12-14T00:00:00.000Z' }, NOW)).toBe(false);
  });

  it('is not active when no lock is set or the value is unusable', () => {
    expect(isStudentLockActive({ studentLockAt: null }, NOW)).toBe(false);
    expect(isStudentLockActive({ studentLockAt: 'not a date' }, NOW)).toBe(false);
    expect(isStudentLockActive({}, NOW)).toBe(false);
    expect(isStudentLockActive(null, NOW)).toBe(false);
    expect(isStudentLockActive(undefined, NOW)).toBe(false);
  });
});

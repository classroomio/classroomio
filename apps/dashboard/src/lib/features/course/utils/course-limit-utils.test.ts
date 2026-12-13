import { describe, expect, it } from 'vitest';
import { isCourseCreationBlocked } from './course-limit-utils';

describe('isCourseCreationBlocked', () => {
  it('blocks a Free plan whose five courses are used', () => {
    expect(isCourseCreationBlocked({ used: 5, limit: 5 })).toBe(true);
    expect(isCourseCreationBlocked({ used: 4, limit: 5 })).toBe(false);
  });

  it('never blocks an unlimited plan or a missing usage row', () => {
    expect(isCourseCreationBlocked({ used: 40, limit: null })).toBe(false);
    expect(isCourseCreationBlocked(undefined)).toBe(false);
  });
});

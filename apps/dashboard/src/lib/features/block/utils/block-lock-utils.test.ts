import { describe, expect, it } from 'vitest';

import { getLockedBlockTypes } from './block-lock-utils';

describe('getLockedBlockTypes', () => {
  it('locks HTML when the plan includes no storage', () => {
    expect(getLockedBlockTypes({ storageBytes: { used: 0, limit: 0 } })).toEqual(['html']);
  });

  it('locks nothing when the org has storage, even once it is full', () => {
    expect(getLockedBlockTypes({ storageBytes: { used: 10, limit: 10 } })).toEqual([]);
  });

  it('locks nothing when storage is unlimited', () => {
    expect(getLockedBlockTypes({ storageBytes: { used: 10, limit: null } })).toEqual([]);
  });

  it('locks nothing while the limits are unknown', () => {
    expect(getLockedBlockTypes({})).toEqual([]);
  });
});

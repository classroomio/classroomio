import { describe, expect, it } from 'vitest';

import { getLimitBannerResource } from './limit-banner-utils';

describe('getLimitBannerResource', () => {
  it('returns null without limits', () => {
    expect(getLimitBannerResource(undefined)).toBeNull();
    expect(getLimitBannerResource({})).toBeNull();
  });

  it('returns students once learners fill the plan', () => {
    expect(getLimitBannerResource({ students: { used: 200, limit: 200 } })).toBe('students');
    expect(getLimitBannerResource({ students: { used: 199, limit: 200 } })).toBeNull();
  });

  it('returns storage when it is the only limit reached', () => {
    expect(getLimitBannerResource({ storageBytes: { used: 5, limit: 5 } })).toBe('storageBytes');
    expect(getLimitBannerResource({ students: { used: 10, limit: 200 }, storageBytes: { used: 5, limit: 5 } })).toBe(
      'storageBytes'
    );
  });

  it('puts the learner limit ahead of video storage', () => {
    expect(
      getLimitBannerResource({
        storageBytes: { used: 9, limit: 5 },
        students: { used: 10, limit: 10 }
      })
    ).toBe('students');
  });

  it('ignores unlimited resources and resources the plan does not include', () => {
    expect(getLimitBannerResource({ students: { used: 9999, limit: null } })).toBeNull();
    expect(getLimitBannerResource({ storageBytes: { used: 0, limit: 0 } })).toBeNull();
  });
});

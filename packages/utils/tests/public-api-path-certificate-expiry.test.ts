import { describe, expect, it } from 'vitest';

import { ZPublicApiUpdateLearningPath } from '../src/validation/public-api/learning-path';

describe('public API learning path certificate validity', () => {
  it('accepts expiresAfterMonths, null to clear it, and rejects values outside 1-120', () => {
    expect(ZPublicApiUpdateLearningPath.safeParse({ certificate: { expiresAfterMonths: 12 } }).success).toBe(true);
    expect(ZPublicApiUpdateLearningPath.safeParse({ certificate: { expiresAfterMonths: null } }).success).toBe(true);
    expect(ZPublicApiUpdateLearningPath.safeParse({ certificate: { expiresAfterMonths: 0 } }).success).toBe(false);
    expect(ZPublicApiUpdateLearningPath.safeParse({ certificate: { expiresAfterMonths: 121 } }).success).toBe(false);
  });
});

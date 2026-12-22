import { describe, expect, it } from 'vitest';

import { getReturnPath } from './return-path';

describe('getReturnPath', () => {
  it('keeps in-app paths', () => {
    expect(getReturnPath('/org/acme/settings?tab=billing', '/fallback')).toBe('/org/acme/settings?tab=billing');
  });

  it.each([null, '', 'https://evil.example', '//evil.example', '/\\evil.example'])('falls back for %s', (value) => {
    expect(getReturnPath(value, '/fallback')).toBe('/fallback');
  });
});

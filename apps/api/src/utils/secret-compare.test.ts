import { describe, expect, it } from 'vitest';

import { secretsMatch } from './secret-compare';

describe('secretsMatch', () => {
  it('accepts equal secrets', () => {
    expect(secretsMatch('server-key', 'server-key')).toBe(true);
  });

  it('rejects different secrets of the same length', () => {
    expect(secretsMatch('server-kex', 'server-key')).toBe(false);
  });

  it('rejects secrets of different length without throwing', () => {
    expect(secretsMatch('short', 'a-much-longer-secret')).toBe(false);
    expect(secretsMatch('', 'server-key')).toBe(false);
  });
});

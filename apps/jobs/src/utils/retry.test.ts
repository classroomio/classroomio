import { describe, expect, it, vi } from 'vitest';

import { retrying } from './retry';

describe('retrying', () => {
  it('returns as soon as an attempt succeeds', async () => {
    const work = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('redis down'))
      .mockResolvedValue('done');

    expect(await retrying(work, [1, 1, 1])).toBe('done');
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('rejects with the last error after every attempt failed', async () => {
    const work = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('first'))
      .mockRejectedValueOnce(new Error('last'));

    await expect(retrying(work, [1])).rejects.toThrow('last');
    expect(work).toHaveBeenCalledTimes(2);
  });
});

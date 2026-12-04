import { describe, expect, it } from 'vitest';

import { mapLimit } from './map-limit';

describe('mapLimit', () => {
  it('rejects a limit that is not a number instead of returning holes', async () => {
    await expect(mapLimit([1], Number.NaN, async (item) => item)).rejects.toThrow(RangeError);
  });

  it('runs every item at most limit at a time, in input order', async () => {
    let inFlight = 0;
    let most = 0;
    const results = await mapLimit([1, 2, 3, 4], 2, async (item) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;

      return item * 2;
    });

    expect(results).toEqual([2, 4, 6, 8]);
    expect(most).toBe(2);
  });

  it('rejects with the first failure only once the items still running have settled, starting no other', async () => {
    const started: number[] = [];
    let settled = false;
    const mapped = mapLimit([1, 2, 3], 2, async (item) => {
      started.push(item);
      if (item === 1) throw new Error('first');
      await new Promise((resolve) => setTimeout(resolve, 5));
      settled = true;

      return item;
    });

    await expect(mapped).rejects.toThrow('first');
    expect(settled).toBe(true);
    expect(started).toEqual([1, 2]);
  });
});

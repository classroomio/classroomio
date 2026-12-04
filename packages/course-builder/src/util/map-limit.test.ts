import { describe, expect, it } from 'vitest';

import { mapLimit } from './map-limit';

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { promise, release };
}

describe('mapLimit', () => {
  it('rejects a limit that is not a number instead of returning holes', async () => {
    await expect(mapLimit([1], Number.NaN, async (item) => item)).rejects.toThrow(RangeError);
  });

  it('rejects a zero limit when there is work, and accepts empty work', async () => {
    await expect(mapLimit([1], 0, async (item) => item)).rejects.toThrow(RangeError);
    await expect(mapLimit([], 0, async (item) => item)).resolves.toEqual([]);
  });

  it('runs every item at most limit at a time, in input order though item 1 finishes after item 2', async () => {
    const first = deferred();
    let inFlight = 0;
    let most = 0;
    const results = await mapLimit([1, 2, 3, 4], 2, async (item) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      if (item === 1) await first.promise;
      if (item === 3) first.release();
      await Promise.resolve();
      inFlight -= 1;

      return item * 2;
    });

    expect(results).toEqual([2, 4, 6, 8]);
    expect(most).toBe(2);
  });

  it('starts no queued item after a run rejects', async () => {
    const started: number[] = [];
    const slow = deferred();
    const outcome = mapLimit([1, 2, 3, 4], 2, async (item) => {
      started.push(item);
      if (item === 1) throw new Error('fatal');
      await slow.promise;

      return item;
    });
    slow.release();

    await expect(outcome).rejects.toThrow('fatal');
    expect(started).toEqual([1, 2]);
  });

  it('rejects with the first failure only once the items still running have settled', async () => {
    let settled = false;
    const mapped = mapLimit([1, 2, 3], 2, async (item) => {
      if (item === 1) throw new Error('first');
      await new Promise((resolve) => setTimeout(resolve, 5));
      settled = true;

      return item;
    });

    await expect(mapped).rejects.toThrow('first');
    expect(settled).toBe(true);
  });
});

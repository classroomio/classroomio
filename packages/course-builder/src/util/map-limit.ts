/**
 * Maps every item through `run`, at most `limit` at a time, keeping the input order in the result. Throws a RangeError
 * when there is work and `limit` is below 1. Once a run rejects, no queued item is started and that rejection is thrown.
 */
export async function mapLimit<Item, Result>(
  items: readonly Item[],
  limit: number,
  run: (item: Item, index: number) => Promise<Result>
): Promise<Result[]> {
  if (items.length === 0) return [];
  if (!(limit >= 1)) throw new RangeError(`mapLimit needs a limit of at least 1, got ${limit}`);

  const results = new Array<Result>(items.length);
  let next = 0;
  let failed = false;
  const work = async () => {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await run(items[index], index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, work));

  return results;
}

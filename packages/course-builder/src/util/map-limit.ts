/**
 * Maps every item through `run`, at most `limit` at a time, keeping the input order in the result. Throws a RangeError
 * when there is work and `limit` is below 1. Once one item fails no other is started, and the first failure is thrown
 * only after the items still running have settled, so no work of a failed map outlives it.
 */
export async function mapLimit<Item, Result>(
  items: readonly Item[],
  limit: number,
  run: (item: Item, index: number) => Promise<Result>
): Promise<Result[]> {
  if (items.length === 0) return [];
  if (!(limit >= 1)) throw new RangeError(`mapLimit needs a limit of at least 1, got ${limit}`);

  const results = new Array<Result>(items.length);
  const failures: unknown[] = [];
  let next = 0;
  const work = async () => {
    for (let index = next++; index < items.length && !failures.length; index = next++) {
      try {
        results[index] = await run(items[index], index);
      } catch (error) {
        failures.push(error);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, work));
  if (failures.length) throw failures[0];

  return results;
}

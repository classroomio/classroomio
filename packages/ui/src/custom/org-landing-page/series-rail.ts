/** Time one rail step (a node or the segment below it) takes to fill or drain. */
export const SERIES_RAIL_STEP_MS = 140;

/**
 * Delay before rail node `index` changes when the active node moves from
 * `from` to `to`, so a fill runs down the rail and a drain runs back up it.
 */
export function seriesRailNodeDelay(index: number, from: number, to: number, stepMs = SERIES_RAIL_STEP_MS) {
  const steps = to >= from ? index - from : from - index;

  return Math.max(0, steps) * stepMs;
}

/**
 * Delay before the rail segment below node `index` changes when the active node
 * moves from `from` to `to`. Filling, it starts once node `index` is lit;
 * draining, once node `index + 1` has cleared.
 */
export function seriesRailSegmentDelay(index: number, from: number, to: number, stepMs = SERIES_RAIL_STEP_MS) {
  const nodeIndex = to >= from ? index : index + 1;

  return seriesRailNodeDelay(nodeIndex, from, to, stepMs);
}

/**
 * The coverage judge of the gold plan measure, pinned to its own model and effort so the measure does not move when
 * the pipeline's checker role changes, as the groundedness judge is pinned in build-site.mjs.
 */
import { RoutedClient, judgeCoverage } from '../dist/index.js';

export const COVERAGE_JUDGE = { model: 'claude-opus-5-5', effort: 'medium' };

/** Judges how much of the gold course a candidate outline covers, with the pinned judge. Returns the result and cost. */
export async function judgeCoveragePinned(apiKey, gold, candidate) {
  const client = new RoutedClient({ apiKey, roleModels: { checker: COVERAGE_JUDGE } });
  const result = await judgeCoverage(client, gold, candidate);

  return { result, costUsd: client.ledger.totalCostUsd };
}

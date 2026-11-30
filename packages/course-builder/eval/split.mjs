/**
 * Which split of a sites file an eval script runs: `held` selects the held-out split, `customer` the real-customer
 * split, anything else the development split.
 */
export function selectSplit(argv) {
  if (argv.includes('customer')) return 'customer';

  return argv.includes('held') ? 'heldOut' : 'development';
}

/** Stops a script that needs ground truth when it was pointed at the customer split, which has none. */
export function requireGroundTruth(split, scriptName) {
  if (split === 'customer') {
    throw new Error(
      `${scriptName} compares with ground truth, which the customer split does not have. Use customer-report.mjs.`
    );
  }
}

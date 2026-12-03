/**
 * Picks the identifiers worth logging from an organization plan row. The row carries the full Polar payload
 * (customer name, email and billing address), so only an allowlist of keys is returned, never a spread of the row.
 */
export function summarizePlanForLog(plan: unknown) {
  if (!plan || typeof plan !== 'object') return null;

  const { id, orgId, planName, isActive, subscriptionId } = plan as Record<string, unknown>;

  return { id, orgId, planName, isActive, subscriptionId };
}

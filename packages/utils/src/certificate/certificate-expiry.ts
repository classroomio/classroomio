/**
 * Returns the ISO timestamp `months` calendar months after `issuedAtIso`, or null when the certificate never
 * expires (no months, a non-positive count, or an unparseable issue date).
 */
export function computeCertificateExpiresAt(issuedAtIso: string, months: number | null | undefined): string | null {
  if (!months || months <= 0) return null;

  const issuedAt = new Date(issuedAtIso);

  if (Number.isNaN(issuedAt.getTime())) return null;

  const targetMonthIndex = issuedAt.getUTCMonth() + months;
  const lastDayOfTargetMonth = new Date(Date.UTC(issuedAt.getUTCFullYear(), targetMonthIndex + 1, 0)).getUTCDate();
  const expiresAt = new Date(issuedAt);
  expiresAt.setUTCMonth(targetMonthIndex, Math.min(issuedAt.getUTCDate(), lastDayOfTargetMonth));

  return expiresAt.toISOString();
}

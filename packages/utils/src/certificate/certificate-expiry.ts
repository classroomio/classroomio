/**
 * Returns the ISO timestamp `months` calendar months after `issuedAtIso`, or null when the certificate never
 * expires (no months, a non-positive count, or an unparseable issue date).
 */
export function computeCertificateExpiresAt(issuedAtIso: string, months: number | null | undefined): string | null {
  if (!months || months <= 0) return null;

  const issuedAt = new Date(issuedAtIso);

  if (Number.isNaN(issuedAt.getTime())) return null;

  const expiresAt = new Date(issuedAt);
  expiresAt.setMonth(expiresAt.getMonth() + months);

  return expiresAt.toISOString();
}

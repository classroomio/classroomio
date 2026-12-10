import { describe, expect, it } from 'vitest';

import { computeCertificateExpiresAt } from '../src/certificate/certificate-expiry';

describe('computeCertificateExpiresAt', () => {
  it('adds calendar months to the issue date', () => {
    expect(computeCertificateExpiresAt('2026-01-15T10:00:00.000Z', 12)).toBe('2027-01-15T10:00:00.000Z');
  });

  it('returns null when the certificate never expires', () => {
    expect(computeCertificateExpiresAt('2026-01-15T10:00:00.000Z', null)).toBeNull();
    expect(computeCertificateExpiresAt('2026-01-15T10:00:00.000Z', undefined)).toBeNull();
    expect(computeCertificateExpiresAt('2026-01-15T10:00:00.000Z', 0)).toBeNull();
    expect(computeCertificateExpiresAt('2026-01-15T10:00:00.000Z', -3)).toBeNull();
  });

  it('returns null for an unparseable issue date', () => {
    expect(computeCertificateExpiresAt('not-a-date', 6)).toBeNull();
  });
});

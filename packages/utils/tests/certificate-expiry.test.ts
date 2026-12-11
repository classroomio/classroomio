import { describe, expect, it } from 'vitest';

import { computeCertificateExpiresAt } from '../src/certificate/certificate-expiry';

describe('computeCertificateExpiresAt', () => {
  it('adds calendar months to the issue date', () => {
    expect(computeCertificateExpiresAt('2026-01-15T10:00:00.000Z', 12)).toBe('2027-01-15T10:00:00.000Z');
  });

  it('clamps to the last day of a shorter target month', () => {
    expect(computeCertificateExpiresAt('2026-01-31T10:00:00.000Z', 1)).toBe('2026-02-28T10:00:00.000Z');
    expect(computeCertificateExpiresAt('2028-01-31T10:00:00.000Z', 1)).toBe('2028-02-29T10:00:00.000Z');
    expect(computeCertificateExpiresAt('2026-08-31T10:00:00.000Z', 1)).toBe('2026-09-30T10:00:00.000Z');
    expect(computeCertificateExpiresAt('2024-02-29T10:00:00.000Z', 12)).toBe('2025-02-28T10:00:00.000Z');
  });

  it('rolls over the year when months pass December', () => {
    expect(computeCertificateExpiresAt('2026-11-30T10:00:00.000Z', 3)).toBe('2027-02-28T10:00:00.000Z');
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

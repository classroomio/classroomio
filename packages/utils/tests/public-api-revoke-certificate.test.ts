import { describe, expect, it } from 'vitest';

import { ZPublicApiRevokeCertificate } from '../src/validation/public-api/course-certificate';

describe('ZPublicApiRevokeCertificate', () => {
  it('rejects a whitespace-only reason', () => {
    expect(ZPublicApiRevokeCertificate.safeParse({ reason: '   ' }).success).toBe(false);
  });

  it('trims a valid reason', () => {
    expect(ZPublicApiRevokeCertificate.parse({ reason: '  Issued by mistake ' }).reason).toBe('Issued by mistake');
  });

  it('rejects a reason over 500 characters', () => {
    expect(ZPublicApiRevokeCertificate.safeParse({ reason: 'a'.repeat(501) }).success).toBe(false);
  });
});

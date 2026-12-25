import { createHash, timingSafeEqual } from 'crypto';

/**
 * Compares two secrets in constant time regardless of length.
 */
export function secretsMatch(provided: string, expected: string): boolean {
  const providedDigest = createHash('sha256').update(provided).digest();
  const expectedDigest = createHash('sha256').update(expected).digest();

  return timingSafeEqual(providedDigest, expectedDigest);
}

import { describe, expect, it } from 'vitest';

import { redactSecretPaths } from '@api/utils/log-redaction';

describe('log redaction', () => {
  it('removes export link tokens and activity tokens from logged paths', () => {
    const token = 'A'.repeat(43);

    expect(redactSecretPaths(`<-- GET /public-api/data-exports/${token}`)).toBe(
      '<-- GET /public-api/data-exports/[REDACTED]'
    );
    expect(redactSecretPaths(`https://api.test/public-api/data-exports/${token}?x=1`)).toBe(
      'https://api.test/public-api/data-exports/[REDACTED]?x=1'
    );
    expect(redactSecretPaths('--> GET /activity/player/abc.def 200')).toBe('--> GET /activity/player/[REDACTED] 200');
    expect(redactSecretPaths('--> POST /public-api/v1/data/query 200')).toBe('--> POST /public-api/v1/data/query 200');
  });
});

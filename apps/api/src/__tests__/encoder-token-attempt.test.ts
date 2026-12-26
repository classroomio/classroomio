import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mintEncoderJobToken, verifyEncoderJobToken } from '@cio/core/services/assets/encoder-token';

const SECRET = 'test-hls-signing-secret';
const ASSET_ID = '9c858901-8a57-4791-81fe-4c455b099bc9';
const ORG_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

function signLegacyToken(claims: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', SECRET).update(payload).digest('base64url');

  return `${payload}.${signature}`;
}

describe('encoder job token attempt scoping', () => {
  beforeEach(() => {
    vi.stubEnv('HLS_SIGNING_SECRET', SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('round-trips the attempt it was minted for', () => {
    const minted = mintEncoderJobToken({ assetId: ASSET_ID, organizationId: ORG_ID, attempt: 3 });

    expect(verifyEncoderJobToken(minted!.token)).toMatchObject({
      assetId: ASSET_ID,
      organizationId: ORG_ID,
      attempt: 3
    });
  });

  it('gives different attempts different tokens', () => {
    const first = mintEncoderJobToken({ assetId: ASSET_ID, organizationId: ORG_ID, attempt: 1 });
    const second = mintEncoderJobToken({ assetId: ASSET_ID, organizationId: ORG_ID, attempt: 2 });

    expect(first!.token).not.toBe(second!.token);
  });

  it('rejects a validly signed token that names no attempt', () => {
    const exp = Math.floor(Date.now() / 1000) + 600;

    expect(verifyEncoderJobToken(signLegacyToken({ aid: ASSET_ID, oid: ORG_ID, exp }))).toBeNull();
  });
});

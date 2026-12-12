import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseCspDomains } from './csp';

describe('parseCspDomains', () => {
  it('returns an empty list for missing or blank input', () => {
    expect(parseCspDomains(undefined)).toEqual([]);
    expect(parseCspDomains('')).toEqual([]);
    expect(parseCspDomains('   ')).toEqual([]);
    expect(parseCspDomains(', ,')).toEqual([]);
  });

  it('preserves special CSP source tokens and quoted self', () => {
    expect(parseCspDomains("data:, blob:, self, 'self'")).toEqual(['data:', 'blob:', "'self'", "'self'"]);
  });

  it('keeps explicit http(s) URLs and prefixes bare domains', () => {
    expect(parseCspDomains(' https://cdn.example.com , http://localhost:9000 , fonts.gstatic.com ')).toEqual([
      'https://cdn.example.com',
      'http://localhost:9000',
      'https://fonts.gstatic.com'
    ]);
  });
});

describe('applyCspExtensions', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('allows the site preview origin as a frame source for the iframe canvas', async () => {
    vi.stubEnv('PUBLIC_SITE_PREVIEW_URL', 'https://sites.example.com/some/path');
    vi.resetModules();

    const { applyCspExtensions } = await import('./csp');
    const response = new Response('', {
      headers: { 'content-security-policy': "default-src 'self'; frame-src 'self'" }
    });

    expect(applyCspExtensions(response).headers.get('content-security-policy')).toBe(
      "default-src 'self'; frame-src 'self' https://sites.example.com"
    );
  });
});

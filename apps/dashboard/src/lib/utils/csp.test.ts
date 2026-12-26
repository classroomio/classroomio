import { afterEach, describe, expect, it, vi } from 'vitest';

import { applyCspExtensions, parseCspDomains } from './csp';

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
  });

  function responseWithCsp() {
    return new Response('<!doctype html>', {
      headers: {
        'content-type': 'text/html',
        'content-security-policy':
          "default-src 'self'; script-src 'self'; connect-src 'self'; frame-src 'self'; media-src 'self'; img-src 'self'"
      }
    });
  }

  function directiveSources(header: string) {
    const sources = new Map<string, string[]>();

    for (const directive of header.split(';')) {
      const [name, ...values] = directive.trim().split(' ');

      sources.set(name, values);
    }

    return sources;
  }

  it('adds the player origin read from the environment at request time', () => {
    vi.stubEnv('PUBLIC_LESSON_VIDEO_PLAYER_ORIGIN', 'https://video.example.com');

    const header = applyCspExtensions(responseWithCsp()).headers.get('content-security-policy') ?? '';
    const sources = directiveSources(header);

    for (const directive of ['script-src', 'connect-src', 'frame-src', 'media-src', 'img-src']) {
      expect(sources.get(directive)).toContain('https://video.example.com');
    }
  });

  it("lets the fonts of a video's look load from the player origin", () => {
    vi.stubEnv('PUBLIC_LESSON_VIDEO_PLAYER_ORIGIN', 'https://video.example.com');

    const response = new Response('', { headers: { 'content-security-policy': "font-src 'self' data:" } });
    const header = applyCspExtensions(response).headers.get('content-security-policy');

    expect(header).toBe("font-src 'self' data: https://video.example.com");
  });

  it('leaves the policy untouched without a configured player origin', () => {
    vi.stubEnv('PUBLIC_LESSON_VIDEO_PLAYER_ORIGIN', '');

    const header = applyCspExtensions(responseWithCsp()).headers.get('content-security-policy') ?? '';

    expect(header).not.toContain('video.example.com');
  });
});

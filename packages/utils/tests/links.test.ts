import { describe, expect, it } from 'vitest';

import { ensureHttpsProtocol } from '../src/functions/links';

describe('ensureHttpsProtocol', () => {
  it.each([
    ['cdn.example.com/clip.mp4', 'https://cdn.example.com/clip.mp4'],
    ['http://cdn.example.com/clip.mp4', 'https://cdn.example.com/clip.mp4'],
    ['HTTP://cdn.example.com/clip.mp4', 'https://cdn.example.com/clip.mp4'],
    ['https://cdn.example.com/clip.mp4', 'https://cdn.example.com/clip.mp4']
  ])('returns %s as an https URL', (link, expected) => {
    expect(ensureHttpsProtocol(link)).toBe(expected);
  });

  it('keeps everything after the scheme as written', () => {
    expect(ensureHttpsProtocol('http://www.example.com:8443/a/clip.mp4?token=b&expires=a#t=10')).toBe(
      'https://www.example.com:8443/a/clip.mp4?token=b&expires=a#t=10'
    );
  });

  it('returns an empty string for an empty link', () => {
    expect(ensureHttpsProtocol('  ')).toBe('');
  });
});

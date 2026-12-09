import { describe, expect, it } from 'vitest';

import {
  getMediaErrorName,
  getUrlFileExtension,
  sanitizeMediaErrorMessage
} from '../src/functions/video-playback-error';

describe('getMediaErrorName', () => {
  it.each([
    [1, 'MEDIA_ERR_ABORTED'],
    [2, 'MEDIA_ERR_NETWORK'],
    [3, 'MEDIA_ERR_DECODE'],
    [4, 'MEDIA_ERR_SRC_NOT_SUPPORTED']
  ])('names code %i', (code, name) => {
    expect(getMediaErrorName(code)).toBe(name);
  });

  it.each([undefined, null, 0, 5])('falls back for %j', (code) => {
    expect(getMediaErrorName(code)).toBe('UNKNOWN_MEDIA_ERROR');
  });
});

describe('getUrlFileExtension', () => {
  it.each([
    ['https://cdn.example.com/videos/intro.MP4', 'mp4'],
    ['https://cdn.example.com/a/b/clip.webm?token=secret#t=10', 'webm'],
    ['/hls/asset-id/master.m3u8', 'm3u8'],
    ['https://example.com/archive.tar.gz', 'gz']
  ])('reads the extension of %s', (url, extension) => {
    expect(getUrlFileExtension(url)).toBe(extension);
  });

  it.each([
    ['https://www.loom.com/share/abc123'],
    ['https://example.com/'],
    ['https://example.com/.hidden'],
    ['https://example.com/video.mp4%20extra'],
    ['https://example.com/file.this-is-not-an-extension'],
    [''],
    [null],
    [undefined]
  ])('returns null for %j', (url) => {
    expect(getUrlFileExtension(url)).toBeNull();
  });

  it('never returns part of the host or query', () => {
    expect(getUrlFileExtension('https://videos.example.com?file=clip.mp4')).toBeNull();
  });
});

describe('sanitizeMediaErrorMessage', () => {
  it('keeps a plain browser message', () => {
    expect(sanitizeMediaErrorMessage('MEDIA_ELEMENT_ERROR: Format error')).toBe('MEDIA_ELEMENT_ERROR: Format error');
  });

  it('removes URLs and the tokens in them', () => {
    const message = 'Failed to load https://bucket.example.com/v.mp4?X-Amz-Signature=abc123 (403)';

    expect(sanitizeMediaErrorMessage(message)).toBe('Failed to load [url] (403)');
  });

  it('caps the length', () => {
    expect(sanitizeMediaErrorMessage('x'.repeat(500))).toHaveLength(200);
  });

  it.each(['', '   ', null, undefined])('returns undefined for %j', (message) => {
    expect(sanitizeMediaErrorMessage(message)).toBeUndefined();
  });
});

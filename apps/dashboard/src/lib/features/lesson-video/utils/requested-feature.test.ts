// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rememberRequestedFeature, takeRequestedFeature } from './requested-feature';

const arriveWith = (search: string) => rememberRequestedFeature(new URLSearchParams(search));

describe('the feature a visitor came for', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('is kept until it is taken, once', () => {
    arriveWith('?feature=video-maker&email=ada%40test.com');
    arriveWith('?email=ada%40test.com');

    expect(takeRequestedFeature('video-maker')).toBe(true);
    expect(takeRequestedFeature('video-maker')).toBe(false);
  });

  it.each([
    '?feature=',
    '?feature=Video-Maker',
    '?feature=https://evil.test',
    '?feature=//evil.test',
    '?redirect=video-maker'
  ])('is not taken from %s', (search) => {
    arriveWith(search);

    expect(localStorage).toHaveLength(0);
    expect(takeRequestedFeature('video-maker')).toBe(false);
  });

  it('does not break the page where the browser keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => arriveWith('?feature=video-maker')).not.toThrow();
    expect(takeRequestedFeature('video-maker')).toBe(false);
  });
});

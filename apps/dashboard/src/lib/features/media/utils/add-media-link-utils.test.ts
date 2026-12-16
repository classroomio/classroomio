import { describe, expect, it } from 'vitest';

import { parseMediaLinks } from './add-media-link-utils';

describe('parseMediaLinks', () => {
  it('reads one YouTube link per line and drops duplicates', () => {
    const links = parseMediaLinks(
      'https://www.youtube.com/watch?v=ysPbXH0LpIE\nhttps://youtu.be/ysPbXH0LpIE\nhttps://youtu.be/dQw4w9WgXcQ',
      'youtube'
    );

    expect(links).toHaveLength(2);
  });

  it('ignores links from another provider', () => {
    expect(parseMediaLinks('https://vimeo.com/76979871', 'youtube')).toEqual([]);
    expect(parseMediaLinks('https://www.youtube.com/watch?v=ysPbXH0LpIE', 'vimeo')).toEqual([]);
  });

  it('accepts any web link for an embed and rejects other text', () => {
    expect(parseMediaLinks('example.com/video\nnot a link', 'embed')).toEqual(['https://example.com/video']);
  });

  it('returns nothing for empty input', () => {
    expect(parseMediaLinks('  \n ', 'embed')).toEqual([]);
  });
});

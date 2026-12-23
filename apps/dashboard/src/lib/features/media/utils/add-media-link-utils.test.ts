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

  it('reads an iframe snippet that spans several lines as one link', () => {
    const snippet = '<iframe\n  src="https://example.com/video"\r\n  title="Intro, part 1"\n></iframe>';

    expect(parseMediaLinks(snippet, 'embed')).toEqual(['https://example.com/video']);
    expect(parseMediaLinks(`${snippet}\nexample.com/other`, 'embed')).toEqual([
      'https://example.com/video',
      'https://example.com/other'
    ]);
  });

  it('keeps a comma inside an iframe address and the order of the links', () => {
    const input = 'example.com/first\n<iframe src="https://example.com/embed?playlist=a,b"></iframe>, example.com/last';

    expect(parseMediaLinks(input, 'embed')).toEqual([
      'https://example.com/first',
      'https://example.com/embed?playlist=a%2Cb',
      'https://example.com/last'
    ]);
  });

  it('returns nothing for empty input', () => {
    expect(parseMediaLinks('  \n ', 'embed')).toEqual([]);
  });
});

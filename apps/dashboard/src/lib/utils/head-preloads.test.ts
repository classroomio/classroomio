import { describe, expect, it } from 'vitest';

import { createHeadPreloadOptions } from './head-preloads';

function renderPage(chunks: string[]) {
  const options = createHeadPreloadOptions();
  const preloaded = [
    options.preload!({ type: 'js', path: './_app/immutable/entry/start.js' }),
    options.preload!({ type: 'css', path: './_app/immutable/assets/0.css' }),
    options.preload!({ type: 'js', path: './_app/immutable/nodes/0.js' }),
    options.preload!({ type: 'font', path: './_app/immutable/assets/font.woff2' })
  ];
  const html = chunks.map((chunk, index) =>
    options.transformPageChunk!({ html: chunk, done: index === chunks.length - 1 })
  );

  return { preloaded, html };
}

describe('createHeadPreloadOptions', () => {
  it('keeps the default preloads: JS and CSS, not fonts', () => {
    const { preloaded } = renderPage(['<html><head></head><body></body></html>']);

    expect(preloaded).toEqual([true, true, true, false]);
  });

  it('writes each JS preload into the head as a modulepreload link', () => {
    const { html } = renderPage(['<html><head><title>Academy</title></head><body></body></html>']);

    expect(html[0]).toBe(
      '<html><head><title>Academy</title>' +
        '<link rel="modulepreload" href="./_app/immutable/entry/start.js">' +
        '<link rel="modulepreload" href="./_app/immutable/nodes/0.js">' +
        '</head><body></body></html>'
    );
  });

  it('writes the links once when the page streams in several chunks', () => {
    const { html } = renderPage(['<html><head></head><body>', '<p></head> as text</p></body></html>']);

    expect(html[0]).toBe(
      '<html><head>' +
        '<link rel="modulepreload" href="./_app/immutable/entry/start.js">' +
        '<link rel="modulepreload" href="./_app/immutable/nodes/0.js">' +
        '</head><body>'
    );
    expect(html[1]).toBe('<p></head> as text</p></body></html>');
  });

  it("sets the page language from the academy's enforced locale", () => {
    const options = createHeadPreloadOptions(undefined, () => 'fr');
    const html = options.transformPageChunk!({ html: '<html lang="en"><head></head><body></body></html>', done: true });

    expect(html).toContain('<html lang="fr">');
  });

  it('ignores a language that is not a locale code', () => {
    const options = createHeadPreloadOptions(undefined, () => 'fr" onload="x');
    const html = options.transformPageChunk!({ html: '<html lang="en"><head></head><body></body></html>', done: true });

    expect(html).toContain('<html lang="en">');
  });
});

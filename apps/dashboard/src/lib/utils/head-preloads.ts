import type { ResolveOptions } from '@sveltejs/kit';

const HEAD_CLOSE_TAG = '</head>';

/**
 * Builds `resolve()` options that keep SvelteKit's default CSS and JS preloads but write the JS ones
 * into the page `<head>` as `<link rel="modulepreload">` tags. Pair it with deleting the `Link`
 * response header, which then only repeats them.
 */
export function createHeadPreloadOptions(): Pick<ResolveOptions, 'preload' | 'transformPageChunk'> {
  const modulePaths: string[] = [];
  let headWritten = false;

  return {
    preload: ({ type, path }) => {
      if (type === 'js') modulePaths.push(path);

      return type === 'js' || type === 'css';
    },
    transformPageChunk: ({ html }) => {
      if (headWritten || !html.includes(HEAD_CLOSE_TAG)) return html;

      headWritten = true;
      const preloadTags = modulePaths.map((path) => `<link rel="modulepreload" href="${path}">`).join('');

      return html.replace(HEAD_CLOSE_TAG, `${preloadTags}${HEAD_CLOSE_TAG}`);
    }
  };
}

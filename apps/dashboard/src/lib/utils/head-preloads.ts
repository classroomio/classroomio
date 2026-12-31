import type { ResolveOptions } from '@sveltejs/kit';
import { applyOrgThemeToHtml } from '$lib/utils/functions/org-theme-html';

const HEAD_CLOSE_TAG = '</head>';

/**
 * Builds `resolve()` options that keep SvelteKit's default CSS and JS preloads but write the JS ones
 * into the page `<head>` as `<link rel="modulepreload">` tags. Pair it with deleting the `Link`
 * response header, which then only repeats them.
 */
export function createHeadPreloadOptions(
  getOrgTheme: () => string | undefined = () => undefined
): Pick<ResolveOptions, 'preload' | 'transformPageChunk'> {
  const modulePaths: string[] = [];
  let headWritten = false;
  const themeState = { bodyWritten: false, styleWritten: false };

  return {
    preload: ({ type, path }) => {
      if (type === 'js') modulePaths.push(path);

      return type === 'js' || type === 'css';
    },
    transformPageChunk: ({ html }) => {
      const themedHtml = applyOrgThemeToHtml(html, getOrgTheme(), themeState);

      if (headWritten || !themedHtml.includes(HEAD_CLOSE_TAG)) return themedHtml;

      headWritten = true;
      const preloadTags = modulePaths.map((path) => `<link rel="modulepreload" href="${path}">`).join('');

      return themedHtml.replace(HEAD_CLOSE_TAG, `${preloadTags}${HEAD_CLOSE_TAG}`);
    }
  };
}

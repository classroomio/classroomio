import type { ResolveOptions } from '@sveltejs/kit';
import { applyOrgThemeToHtml } from '$lib/utils/functions/org-theme-html';

const HEAD_CLOSE_TAG = '</head>';
const DEFAULT_HTML_LANG_TAG = '<html lang="en">';
const HTML_LANG_PATTERN = /^[a-z]{2}(?:-[A-Z]{2})?$/;

function applyHtmlLang(html: string, lang: string | undefined): string {
  if (!lang || lang === 'en' || !HTML_LANG_PATTERN.test(lang)) return html;

  return html.replace(DEFAULT_HTML_LANG_TAG, `<html lang="${lang}">`);
}

/**
 * Builds `resolve()` options that keep SvelteKit's default CSS and JS preloads but write the JS ones
 * into the page `<head>` as `<link rel="modulepreload">` tags. Pair it with deleting the `Link`
 * response header, which then only repeats them. A page language other than English replaces the
 * `lang` attribute app.html sets.
 */
export function createHeadPreloadOptions(
  getOrgTheme: () => string | undefined = () => undefined,
  getHtmlLang: () => string | undefined = () => undefined
): Pick<ResolveOptions, 'preload' | 'transformPageChunk'> {
  const modulePaths: string[] = [];
  let headWritten = false;
  let langWritten = false;
  const themeState = { bodyWritten: false, styleWritten: false };

  return {
    preload: ({ type, path }) => {
      if (type === 'js') modulePaths.push(path);

      return type === 'js' || type === 'css';
    },
    transformPageChunk: ({ html }) => {
      const langHtml = langWritten ? html : applyHtmlLang(html, getHtmlLang());
      langWritten ||= html.includes('<html');
      const themedHtml = applyOrgThemeToHtml(langHtml, getOrgTheme(), themeState);

      if (headWritten || !themedHtml.includes(HEAD_CLOSE_TAG)) return themedHtml;

      headWritten = true;
      const preloadTags = modulePaths.map((path) => `<link rel="modulepreload" href="${path}">`).join('');

      return themedHtml.replace(HEAD_CLOSE_TAG, `${preloadTags}${HEAD_CLOSE_TAG}`);
    }
  };
}

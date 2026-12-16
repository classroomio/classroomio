import { buildCustomThemeCss } from '$lib/utils/functions/theme';

const NAMED_THEME_PATTERN = /^[a-z]+$/;
const HEX_THEME_PATTERN = /^#[0-9a-fA-F]{3,8}$/;
const BODY_OPEN_TAG = '<body';
const HEAD_CLOSE_TAG = '</head>';

export interface OrgThemeHtmlState {
  bodyWritten: boolean;
  styleWritten: boolean;
}

/**
 * Writes the org theme into server-rendered HTML so the first paint is already branded.
 * Ignores themes that are neither a plain name nor a hex colour, since the value is admin-supplied.
 */
export function applyOrgThemeToHtml(html: string, theme: string | undefined, state: OrgThemeHtmlState): string {
  if (!theme) return html;

  const isHex = HEX_THEME_PATTERN.test(theme);
  if (!isHex && !NAMED_THEME_PATTERN.test(theme)) return html;

  let themedHtml = html;

  if (isHex && !state.styleWritten && themedHtml.includes(HEAD_CLOSE_TAG)) {
    state.styleWritten = true;
    themedHtml = themedHtml.replace(HEAD_CLOSE_TAG, `<style>${buildCustomThemeCss(theme)}</style>${HEAD_CLOSE_TAG}`);
  }

  if (!state.bodyWritten && themedHtml.includes(BODY_OPEN_TAG)) {
    state.bodyWritten = true;
    themedHtml = themedHtml.replace(BODY_OPEN_TAG, `${BODY_OPEN_TAG} data-theme="${theme}"`);
  }

  return themedHtml;
}

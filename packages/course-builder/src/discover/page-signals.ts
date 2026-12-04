import * as cheerio from 'cheerio';
import type { FetchResponse } from '../fetch/types';

const META_REFRESH =
  /<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["']\s*\d+\s*;\s*url\s*=\s*['"]?([^"'>\s]+)/i;
const META_REFRESH_REVERSED =
  /<meta[^>]+content\s*=\s*["']\s*\d+\s*;\s*url\s*=\s*['"]?([^"'>\s]+)[^>]*http-equiv\s*=\s*["']?refresh/i;
const LOCATION_ASSIGNMENT = /(?:^|[;{}\n()])\s*(?:window\.)?location(?:\.href)?\s*=\s*$/;
const LOCATION_REPLACE = /(?:^|[;{}\n()])\s*location\.replace\(\s*$/;
const REDIRECT_TARGET = /^\s*(https?:\/\/[^\s"'>]+)/;
const CODE_TAIL = 40;
const SHORT_PAGE_BYTES = 4096;

const EXECUTABLE_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'module']);

/** The string literal starting at `at`, with the index just past its closing quote. */
function stringAt(script: string, at: number): { value: string; end: number } {
  const quote = script[at];
  let value = '';
  let index = at + 1;
  while (index < script.length) {
    if (script[index] === '\\') {
      value += script[index + 1] ?? '';
      index += 2;
      continue;
    }
    if (script[index] === quote) return { value, end: index + 1 };

    value += script[index];
    index += 1;
  }

  return { value, end: script.length };
}

/** The URL of the first `location` assignment in a script's code, never one written inside a string or a comment. */
function redirectTarget(script: string): string | null {
  let code = '';
  let redirect: string | null = null;
  let index = 0;
  while (index < script.length) {
    const char = script[index];
    if (char === '/' && script[index + 1] === '/') {
      while (index < script.length && script[index] !== '\n') index += 1;
      continue;
    }
    if (char === '/' && script[index + 1] === '*') {
      const end = script.indexOf('*/', index + 2);
      index = end === -1 ? script.length : end + 2;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      const { value, end } = stringAt(script, index);
      if (redirect === null && (LOCATION_ASSIGNMENT.test(code) || LOCATION_REPLACE.test(code))) {
        redirect = value.match(REDIRECT_TARGET)?.[1] ?? null;
      }
      code = `${code}${char}`.slice(-CODE_TAIL);
      index = end;
      continue;
    }

    code = `${code}${char}`.slice(-CODE_TAIL);
    index += 1;
  }

  return redirect;
}

/** The first `location` assignment inside a script the browser would run; code shown as text on the page never counts. */
function scriptRedirect(html: string): string | null {
  const $ = cheerio.load(html);
  const scripts = $('script:not([src])')
    .toArray()
    .filter((element) => EXECUTABLE_SCRIPT_TYPES.has(($(element).attr('type') ?? '').trim().toLowerCase()));

  for (const element of scripts) {
    const target = redirectTarget($(element).text());
    if (target) return target;
  }

  return null;
}

/**
 * The target of a client-side redirect on a page: a meta refresh, or on very short pages a script that sets
 * `location`. Returns an absolute URL or null.
 */
export function clientRedirectTarget(response: FetchResponse): string | null {
  const head = response.body.slice(0, 64 * 1024).replace(/<!--[\s\S]*?-->/g, ' ');
  const meta = head.match(META_REFRESH) ?? head.match(META_REFRESH_REVERSED);
  const script = response.body.length <= SHORT_PAGE_BYTES ? scriptRedirect(response.body) : null;
  const target = meta?.[1] ?? script;
  if (!target) return null;

  try {
    return new URL(target.replace(/&amp;/g, '&'), response.url).href;
  } catch {
    return null;
  }
}

const CHALLENGE_PHRASES =
  /just a moment|checking your browser|verify(?:ing)? (?:that )?you are (?:a )?human|are you a robot|enable javascript and cookies|captcha|access denied|request blocked|unusual traffic/i;
const CHALLENGE_MAX_TEXT = 2000;

/**
 * Whether an answer is an anti-bot interstitial rather than content: a refusal status, little visible text and the
 * wording such pages use.
 */
export function isBotChallenge(response: FetchResponse): boolean {
  if (response.status !== 403 && response.status !== 503 && response.status !== 429) return false;
  if (visibleTextLength(response.body) > CHALLENGE_MAX_TEXT) return false;

  return CHALLENGE_PHRASES.test(response.body.slice(0, 64 * 1024));
}

/** Whether a URL is a sign-in page, judged by a whole path segment; `auth` counts only as the last one. */
export function isLoginUrl(url: string): boolean {
  try {
    return /(^|\/)(log[-_]?in|sign[-_]?in|sign[-_]?up|sso)(\/|$)|\/auth\/?$/.test(new URL(url).pathname.toLowerCase());
  } catch {
    return false;
  }
}

export function isLoginWall(response: FetchResponse): boolean {
  if (response.status === 401) return true;
  if (isLoginUrl(response.url)) return true;

  const hasPasswordField = /<input[^>]+type=["']?password/i.test(response.body);

  return hasPasswordField && visibleTextLength(response.body) < 1500;
}

export function isParkedDomain(response: FetchResponse): boolean {
  return /this domain (?:is|may be) for sale|domain parking|parkingcrew|sedoparking|buy this domain/i.test(
    response.body.slice(0, 64 * 1024)
  );
}

export function pageTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = match?.[1]?.replace(/\s+/g, ' ').trim();

  return title ? decodeEntities(title) : null;
}

/** The text a reader sees on the page, whitespace collapsed; scripts, styles and markup removed. */
export function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function visibleTextLength(html: string): number {
  return visibleText(html).length;
}

/** Decodes every HTML entity, named or numeric, the way a browser shows the text. */
function decodeEntities(text: string): string {
  return cheerio.load(text, null, false).text();
}

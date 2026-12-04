import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import { marked, type Token, type Tokens } from 'marked';

const CONTROLS = 'button, input, select, textarea';
const WIDGET_MAX_WORDS = 60;
/** Prose a named container may hold beside its controls and still count as a widget; more stays. */
const NAMED_WIDGET_MAX_WORDS = 15;
const WIDGET_KEEPS = 'img, picture, video, iframe, table, pre, code';
const CONTENT_ROOTS = 'main, article, [role="main"]';
const MEDIA = 'img, picture, video, iframe';
const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const WIDGET_NAME =
  /(?:^|[\s_-])(?:feedback|rating|ratings|helpful|vote|votes|voting|survey|poll|newsletter|subscribe|subscription|share|sharing|social|cookie|cookies|consent|widget)(?:$|[\s_-])/i;

function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

function sameSite(href: string | undefined, pageUrl: string): boolean {
  if (!href || href.startsWith('#')) return false;

  try {
    const url = new URL(href, pageUrl);

    return url.host === new URL(pageUrl).host && /^https?:$/.test(url.protocol);
  } catch {
    return false;
  }
}

/** An element that names itself a widget (feedback, rating, sharing, a newsletter form), or a form. */
function isNamedWidget($: cheerio.CheerioAPI, element: Element): boolean {
  if (element.tagName === 'form' || $(element).attr('role') === 'form') return true;

  const names = [
    $(element).attr('class'),
    $(element).attr('id'),
    $(element).attr('aria-label'),
    $(element).attr('data-testid')
  ];

  return names.some((name) => !!name && WIDGET_NAME.test(name));
}

/** An element whose only words are those of its form controls. */
function holdsOnlyControls($: cheerio.CheerioAPI, element: Element): boolean {
  const copy = $(element).clone();
  copy.find(CONTROLS).remove();

  return !countWords(copy.text());
}

/** Words of an element outside its form controls: the prose a named container holds beside its controls. */
function wordsOutsideControls($: cheerio.CheerioAPI, element: Element): number {
  const copy = $(element).clone();
  copy.find(CONTROLS).remove();

  return countWords(copy.text());
}

/**
 * Removes interactive widgets: each form control together with the largest element around it that is a widget, by
 * its name or because it holds nothing but controls. A widget stays short (at most 60 words), holds no image, table
 * or code, and is not the page's main or article element. Article text beside a control stays, and a copy button
 * inside a code sample removes only the button.
 */
function removeWidgets($: cheerio.CheerioAPI): void {
  for (const control of $(CONTROLS).toArray()) {
    let widget: Element = control;
    for (const ancestor of $(control).parents().toArray()) {
      if (ancestor.tagName === 'body' || ancestor.tagName === 'html' || $(ancestor).is(CONTENT_ROOTS)) break;
      if ($(ancestor).is(WIDGET_KEEPS) || $(ancestor).find(WIDGET_KEEPS).length) break;
      if (countWords($(ancestor).text()) > WIDGET_MAX_WORDS) break;

      if (isNamedWidget($, ancestor)) {
        if (wordsOutsideControls($, ancestor) > NAMED_WIDGET_MAX_WORDS) break;

        widget = ancestor;
      } else if (holdsOnlyControls($, ancestor)) {
        widget = ancestor;
      }
    }
    $(widget).remove();
  }
}

function followedByContent($: cheerio.CheerioAPI, node: AnyNode): boolean {
  for (
    let current: AnyNode | null = node;
    current && (current as Element).tagName !== 'body';
    current = current.parent
  ) {
    for (let next = current.nextSibling; next; next = next.nextSibling) {
      if ($(next).text().trim() || $(next).is(MEDIA) || $(next).find(MEDIA).length) return true;
    }
  }

  return false;
}

function isLinkList($: cheerio.CheerioAPI, list: Element, pageUrl: string): boolean {
  const items = $(list).children('li').toArray();

  return (
    items.length > 0 &&
    items.every((item) => {
      const links = $(item).find('a[href]');

      return (
        links.length === 1 &&
        sameSite(links.attr('href'), pageUrl) &&
        $(item).text().replace(/\s+/g, ' ').trim() === links.text().replace(/\s+/g, ' ').trim()
      );
    })
  );
}

/**
 * Removes a bulleted list of links to other pages of the site that ends the content, with the heading that introduces
 * it. A numbered list is a procedure, so it stays.
 */
function removeTrailingLinkList($: cheerio.CheerioAPI, pageUrl: string): void {
  const lists = $('ul, ol')
    .toArray()
    .filter((candidate) => !$(candidate).parents('ul, ol').length);
  const list = lists[lists.length - 1];
  if (!list || list.tagName !== 'ul' || !isLinkList($, list, pageUrl) || followedByContent($, list)) return;

  const heading = $(list).prevAll().first();
  if (heading.length && HEADINGS.has(heading.prop('tagName')?.toLowerCase() ?? '')) heading.remove();
  $(list).remove();
}

/** The HTML content without what the site places around a page's own text: widgets, and a trailing list of links. */
export function withoutChromeHtml(html: string, pageUrl: string): string {
  const $ = cheerio.load(html);
  removeWidgets($);
  removeTrailingLinkList($, pageUrl);

  return $('body').html() ?? '';
}

/** The one link a list item consists of, or null when the item holds anything else. */
function soleLink(item: Tokens.ListItem): Tokens.Link | null {
  const [block, ...rest] = item.tokens.filter((token) => token.type !== 'space');
  if (!block || rest.length || (block.type !== 'text' && block.type !== 'paragraph')) return null;

  const inline = ((block as Tokens.Text).tokens ?? []).filter((token) => token.type !== 'text' || token.text.trim());
  const [link] = inline;

  return inline.length === 1 && link.type === 'link' ? (link as Tokens.Link) : null;
}

function isLinkListToken(token: Token, pageUrl: string): boolean {
  if (token.type !== 'list') return false;

  const list = token as Tokens.List;
  if (list.ordered) return false;

  return (
    list.items.length > 0 &&
    list.items.every((item) => {
      const link = soleLink(item);

      return !!link && sameSite(link.href, pageUrl);
    })
  );
}

/** The Markdown content without a trailing bulleted list of links to other pages of the site, and the heading before it. */
export function withoutChromeMarkdown(markdown: string, pageUrl: string): string {
  const tokens = marked.lexer(markdown);
  const meaningful = tokens.filter((token) => token.type !== 'space');
  const last = meaningful[meaningful.length - 1];
  if (!last || !isLinkListToken(last, pageUrl)) return markdown;

  const before = meaningful[meaningful.length - 2];
  const dropped = new Set<Token>([last, ...(before?.type === 'heading' ? [before] : [])]);

  return tokens
    .filter((token) => !dropped.has(token))
    .map((token) => token.raw)
    .join('');
}

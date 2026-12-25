import sanitizeHtml from 'sanitize-html';
import type { ChangelogEntry } from '$lib/utils/types';

const YOUTUBE_URL_PATTERN =
  /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^\s)]*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

const NAMED_ENTITIES: Record<string, string> = {
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  amp: '&'
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const codePoint = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);

      return Number.isFinite(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
    }

    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function readTag(block: string, tag: string): string | null {
  const raw = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1];

  if (raw === undefined) return null;

  const cdata = raw.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);

  return cdata ? cdata[1] : decodeEntities(raw);
}

function readTags(block: string, tag: string): string[] {
  return [...block.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))]
    .map(([, value]) => decodeEntities(value).trim())
    .filter(Boolean);
}

function toPlainText(html: string): string {
  return decodeEntities(sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }))
    .replace(/\s+/g, ' ')
    .trim();
}

function hasYoutubeLink(html: string): boolean {
  return YOUTUBE_URL_PATTERN.test(decodeEntities(html));
}

/**
 * The first paragraph that has text and no YouTube link, so a lone image or the video line never becomes the summary.
 */
function extractSummary(contentHtml: string, description: string | null): string | null {
  for (const [, paragraph] of contentHtml.matchAll(/<p>([\s\S]*?)<\/p>/g)) {
    if (hasYoutubeLink(paragraph)) continue;

    const text = toPlainText(paragraph);

    if (text) return text;
  }

  return description ? toPlainText(description) || null : null;
}

function toChangelogEntry(block: string): ChangelogEntry | null {
  const title = readTag(block, 'title')?.trim();
  const url = readTag(block, 'link')?.trim();
  const slug = url?.split('/').filter(Boolean).pop();
  const publishedAt = Date.parse(readTag(block, 'pubDate') ?? '');

  if (!title || !url || !slug || Number.isNaN(publishedAt)) return null;

  const contentHtml = readTag(block, 'content:encoded') ?? '';

  return {
    id: slug,
    title,
    summary: extractSummary(contentHtml, readTag(block, 'description')),
    videoId: decodeEntities(contentHtml).match(YOUTUBE_URL_PATTERN)?.[1] ?? null,
    url,
    coverUrl: contentHtml.match(/<img[^>]*\ssrc="([^"]+)"/)?.[1].replace(/&amp;/g, '&') ?? null,
    publishedAt: new Date(publishedAt).toISOString(),
    tags: readTags(block, 'category')
  };
}

/**
 * Turns the UserJot updates RSS feed into changelog entries, newest first. Skips items it cannot read, and
 * returns an empty list for anything that is not a feed.
 *
 * Per item: `id` is the last segment of the entry URL, `coverUrl` is the first image in the body, `videoId` is the
 * first YouTube link in the body, and `summary` is the first paragraph with text that carries no YouTube link
 * (the feed's own `description` is cut short with an ellipsis, so it is only the fallback).
 */
export function parseChangelogFeed(xml: string): ChangelogEntry[] {
  return [...xml.matchAll(/<item>[\s\S]*?<\/item>/g)]
    .map(([block]) => toChangelogEntry(block))
    .filter((entry): entry is ChangelogEntry => entry !== null)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

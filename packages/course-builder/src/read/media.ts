import * as cheerio from 'cheerio';
import type { Element } from 'domhandler';
import { marked, type Token, type Tokens } from 'marked';

import type { PageContent } from '../sources/types';

export interface PageImage {
  url: string;
  alt: string;
  caption: string | null;
  nearestHeading: string | null;
  /** Where the host stored its copy, once captured. Null when capture failed or no capture hook was given. */
  storedUrl?: string | null;
}

export interface PageVideo {
  embedUrl: string;
  title: string | null;
}

export interface PageMedia {
  images: PageImage[];
  videos: PageVideo[];
  /** The page's oEmbed discovery link, used to identify an embedded player without a list of providers. */
  oembedUrl: string | null;
}

const MIN_IMAGE_SIZE = 64;
const SECTION_HEADINGS = new Set(['h1', 'h2', 'h3', 'h4']);
const OEMBED_LINK = /<link\b[^>]*type=["']application\/json\+oembed["'][^>]*>/i;

function absolute(value: string | undefined, pageUrl: string): string | null {
  if (!value || value.startsWith('data:')) return null;

  try {
    return new URL(value, pageUrl).href;
  } catch {
    return null;
  }
}

function htmlMedia(html: string, pageUrl: string): Pick<PageMedia, 'images' | 'videos'> {
  const $ = cheerio.load(html);
  const images: PageImage[] = [];
  const videos: PageVideo[] = [];

  let heading: string | null = null;
  $('h1, h2, h3, h4, img').each((_, element: Element) => {
    const tag = element.tagName.toLowerCase();
    if (SECTION_HEADINGS.has(tag)) {
      heading = $(element).text().trim() || heading;
      return;
    }

    const image = $(element);
    const width = Number(image.attr('width') ?? 0);
    const height = Number(image.attr('height') ?? 0);
    if ((width && width < MIN_IMAGE_SIZE) || (height && height < MIN_IMAGE_SIZE)) return;

    const url = absolute(image.attr('src'), pageUrl) ?? absolute(image.attr('data-src'), pageUrl);
    if (!url) return;

    const caption = image.closest('figure').find('figcaption').text().trim() || null;
    images.push({ url, alt: image.attr('alt') ?? '', caption, nearestHeading: heading });
  });

  $('iframe[src], video[src], video source[src]').each((_, element) => {
    const embedUrl = absolute($(element).attr('src'), pageUrl);
    if (embedUrl) videos.push({ embedUrl, title: $(element).attr('title') ?? null });
  });

  return { images, videos };
}

function markdownImages(tokens: Token[], pageUrl: string, heading: { text: string | null }): PageImage[] {
  const images: PageImage[] = [];
  for (const token of tokens) {
    if (token.type === 'heading') heading.text = (token as Tokens.Heading).text.trim() || heading.text;

    if (token.type === 'image') {
      const image = token as Tokens.Image;
      const url = absolute(image.href, pageUrl);
      if (url) images.push({ url, alt: image.text, caption: null, nearestHeading: heading.text });
      continue;
    }

    const nested = token.type === 'list' ? (token as Tokens.List).items : (token as { tokens?: Token[] }).tokens;
    if (nested?.length) images.push(...markdownImages(nested, pageUrl, heading));
  }

  return images;
}

function markdownMedia(markdown: string, pageUrl: string): Pick<PageMedia, 'images' | 'videos'> {
  const images = markdownImages(marked.lexer(markdown), pageUrl, { text: null });

  return { images, videos: htmlMedia(markdown, pageUrl).videos };
}

/** Images and embedded videos in a page's content, with what a later stage needs to place them next to the text. */
export function pageMedia(content: PageContent, fullHtml: string, pageUrl: string): PageMedia {
  const media = content.format === 'html' ? htmlMedia(content.text, pageUrl) : markdownMedia(content.text, pageUrl);
  const oembedLink = fullHtml.match(OEMBED_LINK)?.[0];
  const oembedHref = oembedLink ? cheerio.load(oembedLink)('link').attr('href') : undefined;

  return { ...media, oembedUrl: absolute(oembedHref, pageUrl) };
}

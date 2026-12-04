import { registrableDomain } from '../discover/brand';

export const MAX_PDF_FILES = 10;
export const MAX_PDF_BYTES = 5 * 1024 * 1024;
export const MAX_CAPTIONED_VIDEOS = 5;
const MIN_DOCUMENT_WORDS = 150;
const CAPTION_PARAGRAPH_SENTENCES = 5;
const CAPTION_PARAGRAPH_WORDS = 80;

/** The text a host's captions provider returns for one video. */
export interface VideoCaptions {
  /** The video's canonical page, which names the source. */
  url: string;
  title: string | null;
  text: string;
  language: string | null;
}

/** A `signal` that aborts means the read no longer needs the answer. */
export type PdfTextExtractor = (bytes: Buffer, options?: { signal?: AbortSignal }) => Promise<string>;
export type CaptionsProvider = (
  video: { url: string; title: string | null },
  options?: { signal?: AbortSignal }
) => Promise<VideoCaptions | null>;

export function isPdfUrl(url: string): boolean {
  try {
    return new URL(url).pathname.toLowerCase().endsWith('.pdf');
  } catch {
    return false;
  }
}

/** Whether a link stays on the source's host or the brand's own domain, the only places a read follows a file to. */
export function isOwnHost(url: string, sourceHost: string, brandDomain: string): boolean {
  try {
    const host = new URL(url).host;

    return host === sourceHost || registrableDomain(host) === brandDomain;
  } catch {
    return false;
  }
}

function humanName(url: string): string {
  const file = new URL(url).pathname.split('/').filter(Boolean).pop() ?? url;
  let name = file;
  try {
    name = decodeURIComponent(file);
  } catch {
    name = file;
  }

  return name
    .replace(/\.pdf$/i, '')
    .replace(/[-_+]+/g, ' ')
    .trim();
}

function isHeading(line: string, blankBefore: boolean, blankAfter: boolean): boolean {
  const text = line.trim();
  if (!text || text.length > 80 || /[.!?,;]$/.test(text)) return false;
  if (/^\d+(?:\.\d+)*\.?\s+\p{Lu}/u.test(text)) return true;

  const letters = text.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) return true;

  return blankBefore && blankAfter && text.split(/\s+/).length <= 8 && /^\p{Lu}/u.test(text);
}

/**
 * Turns the text of a PDF into a titled Markdown document: page numbers dropped, wrapped lines joined into paragraphs,
 * and short numbered, capitalised or set-apart lines made headings. Null when the document has too little text to teach.
 */
export function pdfToMarkdown(text: string, url: string): { title: string; markdown: string } | null {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/\f/g, '\n\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .filter((line) => !/^\s*(?:page\s+)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?\s*$/i.test(line));

  const blocks: string[] = [];
  let paragraph: string[] = [];
  let title: string | null = null;
  const flush = () => {
    if (!paragraph.length) return;

    let text = paragraph[0];
    for (const next of paragraph.slice(1)) {
      if (/[\p{L}]-$/u.test(text)) text = /^\p{L}/u.test(next) ? text.slice(0, -1) + next : `${text}${next}`;
      else text = text.endsWith('-') ? `${text}${next}` : `${text} ${next}`;
    }
    blocks.push(text.replace(/\s+/g, ' '));
    paragraph = [];
  };

  lines.forEach((line, index) => {
    if (!line.trim()) {
      flush();

      return;
    }
    if (isHeading(line, !lines[index - 1]?.trim(), !lines[index + 1]?.trim())) {
      flush();
      const heading = line.trim().replace(/^\d+(?:\.\d+)*\.?\s+/, '');
      title ??= heading;
      blocks.push(`## ${heading}`);

      return;
    }

    paragraph.push(line.trim());
  });
  flush();

  const body = blocks.join('\n\n');
  if (body.split(/\s+/).filter(Boolean).length < MIN_DOCUMENT_WORDS) return null;

  const name = title ?? humanName(url);

  return { title: name, markdown: `# ${name}\n\n${body.replace(/^## .*\n\n/, (heading) => (title ? '' : heading))}` };
}

/**
 * Splits a transcript into paragraphs: five sentences each when it is punctuated, about eighty words when it is the
 * unpunctuated run of an automatic transcript.
 */
export function captionsToMarkdown(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const sentences = flat.split(/(?<=[.!?])\s+/).filter(Boolean);
  const paragraphs: string[] = [];

  if (sentences.length > 1 && flat.length / sentences.length < 400) {
    for (let index = 0; index < sentences.length; index += CAPTION_PARAGRAPH_SENTENCES) {
      paragraphs.push(sentences.slice(index, index + CAPTION_PARAGRAPH_SENTENCES).join(' '));
    }
  } else {
    const words = flat.split(' ');
    for (let index = 0; index < words.length; index += CAPTION_PARAGRAPH_WORDS) {
      paragraphs.push(words.slice(index, index + CAPTION_PARAGRAPH_WORDS).join(' '));
    }
  }

  return paragraphs.join('\n\n');
}

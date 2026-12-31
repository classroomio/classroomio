import { createSanitizeHtmlConfig } from '@cio/utils/functions';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';
import DOMPurify from 'isomorphic-dompurify';

import { archiveMedia, isAudioPath, isPagePath, mediaKindOf, shortHash, type TResolvedRef } from './shared';

export type TPackageBlock = TMigrationConvertedPackage['courses'][number]['lessons'][number]['blocks'][number];

/** Something on a page that does not come across, reported once per kind and page. */
export type TPageNote = { kind: string; reason: string };

const EMBED_TAGS = new Set(['iframe', 'object', 'embed']);
const NOTES = {
  embed: 'Embedded content (iframes and plugins) is removed from pages',
  audio: 'Audio on pages is not imported',
  page_link: 'Links to other pages and activities of the course are removed; their text stays',
  missing_file: 'A file the page refers to is not in the export',
  file: 'Files of a type lessons cannot hold are not imported; the link text stays'
} as const;

function sanitizeToBody(html: string) {
  const body = DOMPurify.sanitize(html, { ...createSanitizeHtmlConfig(), RETURN_DOM: true }) as HTMLElement;
  const removed = DOMPurify.removed.some(
    (entry) => 'element' in entry && EMBED_TAGS.has(String(entry.element?.nodeName).toLowerCase())
  );

  return { body, removed };
}

/** The text of an HTML fragment, with its whitespace collapsed. */
export function plainText(html: string) {
  const { body } = sanitizeToBody(html);

  return (body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function hasImages(html: string) {
  return sanitizeToBody(html).body.querySelector('img') !== null;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function linkNote(url: string, title: string) {
  return `<p><a href="${escapeHtml(url)}">${escapeHtml(title)}</a></p>`;
}

/** One block for a whole file, or null when lessons cannot hold its type. */
export function fileBlock(path: string, name: string, sourceId: string, fileName?: string): TPackageBlock | null {
  const kind = mediaKindOf(fileName ?? path);
  if (kind === 'image') {
    return { type: 'image', media: archiveMedia(path, kind, fileName), alt: name.slice(0, 300), sourceId };
  }
  if (kind === 'video') return { type: 'video', media: archiveMedia(path, kind, fileName), sourceId };
  if (kind === 'document') {
    return {
      type: 'document',
      name: (name || (fileName ?? path).split('/').pop() || 'Document').slice(0, 255),
      media: archiveMedia(path, kind, fileName),
      sourceId
    };
  }

  return null;
}

/** Removes platform placeholders left in the text (they stand for links that cannot work here); returns how many. */
function stripPlaceholders(body: HTMLElement, pattern: RegExp | undefined) {
  if (!pattern) return 0;
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  const walker = body.ownerDocument.createTreeWalker(body, 4);
  let removed = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue ?? '';
    const cleaned = value.replace(global, () => {
      removed += 1;
      return '';
    });
    if (cleaned !== value) node.nodeValue = cleaned.replace(/ {2,}/g, ' ');
  }

  return removed;
}

function unwrap(element: Element) {
  element.replaceWith(...Array.from(element.childNodes));
}

/**
 * Turns a page into blocks. The page is sanitized first; images, videos and documents it refers to inside the
 * export become their own blocks right after the paragraph that held them, as a note cannot point at a file that
 * is not uploaded yet. `resolve` maps a reference to a file of the export. Block sourceIds start with `prefix`.
 */
export function convertPageHtml(input: {
  html: string;
  prefix: string;
  resolve: (ref: string) => TResolvedRef;
  /** Platform links to other content of the course (for example Canvas `$WIKI_REFERENCE$`). */
  isCourseLink?: (ref: string) => boolean;
  /** Platform placeholders to remove from the text, such as Canvas `$CANVAS_OBJECT_REFERENCE$/quizzes/1`. */
  placeholders?: RegExp;
}): { blocks: TPackageBlock[]; notes: TPageNote[]; placeholders: number } {
  const { body, removed } = sanitizeToBody(input.html);
  const placeholders = stripPlaceholders(body, input.placeholders);
  const document = body.ownerDocument;
  const blocks: TPackageBlock[] = [];
  const notes = new Map<string, TPageNote>();
  const note = (kind: keyof typeof NOTES) => notes.set(kind, { kind, reason: NOTES[kind] });
  if (removed) note('embed');

  const usedIds = new Set<string>();
  const uniqueId = (id: string) => {
    let candidate = id;
    for (let count = 2; usedIds.has(candidate); count += 1) candidate = `${id}~${count}`;
    usedIds.add(candidate);
    return candidate;
  };
  let noteCount = 0;
  let current = document.createElement('div');
  const flush = () => {
    if ((current.textContent ?? '').trim() || current.querySelector('img,table,hr,video')) {
      noteCount += 1;
      blocks.push({
        type: 'note',
        html: current.innerHTML.trim(),
        sourceId: uniqueId(`${input.prefix}/text-${noteCount}`)
      });
    }
    current = document.createElement('div');
  };

  const mediaFor = (ref: string, name: string): TPackageBlock | null => {
    if (input.isCourseLink?.(ref)) {
      note('page_link');
      return null;
    }
    const resolved = input.resolve(ref);
    if (!resolved) return null;
    if ('missing' in resolved) {
      note('missing_file');
      return null;
    }
    const named = resolved.fileName ?? resolved.path;
    if (isPagePath(named)) {
      note('page_link');
      return null;
    }
    if (isAudioPath(named)) {
      note('audio');
      return null;
    }
    const block = fileBlock(
      resolved.path,
      name,
      uniqueId(`${input.prefix}/file-${shortHash(resolved.path)}`),
      resolved.fileName
    );
    if (!block) note('file');

    return block;
  };

  for (const node of Array.from(body.childNodes)) {
    const found: TPackageBlock[] = [];
    const holder = document.createElement('div');
    holder.append(node);
    const within = (selector: string) => Array.from(holder.querySelectorAll(selector));

    for (const image of within('img[src]')) {
      const src = image.getAttribute('src') ?? '';
      if (input.resolve(src) === null && !input.isCourseLink?.(src)) continue;
      const block = mediaFor(src, image.getAttribute('alt') ?? '');
      if (block) found.push(block);
      image.remove();
    }
    for (const media of within('video, audio')) {
      const sources = [
        media.getAttribute('src'),
        ...Array.from(media.querySelectorAll('source')).map((source) => source.getAttribute('src'))
      ];
      const local = sources.find((src) => src && input.resolve(src) !== null);
      if (!local) continue;
      const block = mediaFor(local, '');
      if (block) found.push(block);
      media.remove();
    }
    for (const link of within('a[href]')) {
      const href = link.getAttribute('href') ?? '';
      if (input.resolve(href) === null && !input.isCourseLink?.(href)) continue;
      const block = mediaFor(href, (link.textContent ?? '').trim());
      if (block) found.push(block);
      unwrap(link);
    }

    current.append(...Array.from(holder.childNodes));
    if (found.length > 0) {
      flush();
      blocks.push(...found);
    }
  }
  flush();

  return { blocks, notes: [...notes.values()], placeholders };
}

import { createHash } from 'node:crypto';

import { htmlToMarkdown } from '@api/utils/html-to-markdown';
import { listWrittenLessonBlocks } from '@cio/core/services/agent/lesson-blocks';
import type { TLocale } from '@cio/db/types';
import { LESSON_VIDEO_MAX_TEXT_LENGTH } from '@cio/utils/validation/lesson-video';

import type { ServiceVideoLimits } from './service-client';

export interface LessonVideoSource {
  text: string;
  /** Characters of the whole text, before a long one is trimmed. 0 when it has no words. */
  length: number;
  hash: string;
}

function collapse(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

const MARKDOWN_IMAGE = /!\[(?:\\.|[^\]\\])*\]\([^)]*\)/g;
const WHOLE_IMAGE = /^!\[(?:\\.|[^\]\\])*\]\([^)]*\)/;

/** Cuts a long lesson at the cap, leaving out an image whose address the cut would break. */
function trimToLimit(text: string): string {
  if (text.length <= LESSON_VIDEO_MAX_TEXT_LENGTH) return text;

  const kept = text.slice(0, LESSON_VIDEO_MAX_TEXT_LENGTH);
  const lastImageAt = kept.lastIndexOf('![');
  if (lastImageAt < 0) return kept;

  const lastImage = kept.slice(lastImageAt);
  const isCutOff = !lastImage.includes('\n') && !WHOLE_IMAGE.test(lastImage);

  return isCutOff ? kept.slice(0, lastImageAt) : kept;
}

/** Whether the text says anything besides showing pictures. */
export function hasWords(text: string): boolean {
  return text.replace(MARKDOWN_IMAGE, '').trim() !== '';
}

/** The characters a video of this text would be made from, before a long text is trimmed. 0 when it has no words. */
export function textLengthOf(written: string): number {
  const whole = collapse(written);

  return hasWords(whole) ? whole.length : 0;
}

function toMarkdownImage(url: string, label = ''): string {
  const alt = label
    .replace(/<[^>]*>/g, '')
    .replace(/[\\[\]]/g, '\\$&')
    .replace(/\s+/g, ' ')
    .trim();

  return `![${alt}](${new URL(url).href.replace(/[()]/g, (bracket) => (bracket === '(' ? '%28' : '%29'))})`;
}

/**
 * The lesson's readable text: each text block converted from HTML to markdown, an image
 * block as a markdown image, so a video can show it, and other media reduced to their label.
 *
 * The cache key covers everything the video is built from: the organization, the lesson
 * id, the course title, the lesson title, the language and the body. Retitling a lesson
 * therefore produces a new video, and two lessons with identical bodies never share one.
 */
/**
 * The key a first generation is deduplicated by. The service compares the text, the look, the
 * language, both titles and the limits, and refuses a key it already holds for a different request, so the key
 * has to cover the same fields: an honest retry of one request reaches the same key, while a new
 * look or a renamed lesson reaches a new one instead of a conflict it could never clear.
 */
export function lessonVideoGenerationKey(input: {
  contentHash: string;
  theme?: string;
  voice: 'cloud' | 'browser';
  limits?: ServiceVideoLimits;
}): string {
  const { contentHash, theme, voice, limits } = input;
  const limitParts = limits ? [limits.maxNarrationCharacters, limits.maxEditCharacters] : [];

  return createHash('sha256')
    .update([contentHash, theme ?? '', voice, ...limitParts].join('\n\u0000'))
    .digest('hex');
}

const READABLE_FIELDS = ['title', 'question', 'heading', 'name', 'label', 'text', 'answer', 'body', 'note', 'value'];

/** The words a student reads in a structured block, such as flashcards, steps or tabs, one item to a line. */
function readableText(data: Record<string, unknown>): string {
  const line = READABLE_FIELDS.map((field) => data[field])
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .map((value) => String(value).trim())
    .filter(Boolean)
    .join(': ');
  const items = Object.values(data)
    .filter(Array.isArray)
    .flat()
    .map((item) => readableText(item as Record<string, unknown>));

  return [line, ...items].filter(Boolean).join('\n');
}

async function readLessonText(lessonId: string, language: string): Promise<string> {
  const blocks = await listWrittenLessonBlocks(lessonId, language as TLocale);

  const parts: string[] = [];

  for (const block of blocks) {
    if (block.content) {
      const markdown = htmlToMarkdown(block.content);
      if (markdown) parts.push(markdown);
      continue;
    }

    if (block.data) {
      const readable = readableText(block.data);
      if (readable) parts.push(readable);
      continue;
    }

    if (block.imageUrl && URL.canParse(block.imageUrl)) {
      parts.push(toMarkdownImage(block.imageUrl, block.label));
    } else if (block.label) {
      parts.push(block.label);
    }
  }

  return parts.join('\n\n');
}

/** `textLengthOf` a lesson. */
export async function getLessonTextLength(lessonId: string, language: string): Promise<number> {
  const written = await readLessonText(lessonId, language);

  return textLengthOf(written);
}

/** What a video is made from: the lesson's text, or `ownText` when a teacher wrote it for the video. */
export async function buildLessonVideoSource(input: {
  organizationId: string;
  lessonId: string;
  lessonTitle: string;
  courseTitle: string;
  language: string;
  ownText?: string;
}): Promise<LessonVideoSource> {
  const written = input.ownText ?? (await readLessonText(input.lessonId, input.language));
  const length = textLengthOf(written);
  const body = trimToLimit(collapse(written));
  const text = hasWords(body) ? `${input.lessonTitle}\n\n${body}` : '';
  const hash = createHash('sha256')
    .update(
      [input.organizationId, input.lessonId, input.language, input.courseTitle, input.lessonTitle, body].join(
        '\n\u0000'
      )
    )
    .digest('hex');

  return { text, length, hash };
}

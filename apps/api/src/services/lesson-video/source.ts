import { createHash } from 'node:crypto';

import { htmlToMarkdown } from '@api/utils/html-to-markdown';
import { LESSON_VIDEO_MAX_TEXT_CHARS, type TLessonVideoLanguage } from '@cio/utils/validation/lesson-video';
import { listAgentLessonBlocks } from '@cio/core/services/agent/lesson-blocks';
import type { TLocale } from '@cio/db/types';

export interface LessonVideoSource {
  text: string;
  hash: string;
}

function collapse(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * The lesson's readable text: each text block converted from HTML to markdown, media
 * blocks reduced to their label. This is what the model sees and what the cache key
 * hashes, so any edit to the taught text produces a new script.
 */
export async function buildLessonVideoSource(input: {
  lessonId: string;
  lessonTitle: string;
  language: TLessonVideoLanguage;
}): Promise<LessonVideoSource> {
  const blocks = await listAgentLessonBlocks(input.lessonId, input.language as TLocale);

  const parts: string[] = [];

  for (const block of blocks) {
    if (block.content) {
      const markdown = htmlToMarkdown(block.content);
      if (markdown) parts.push(markdown);
      continue;
    }

    if (block.label) parts.push(block.label);
  }

  const body = collapse(parts.join('\n\n')).slice(0, LESSON_VIDEO_MAX_TEXT_CHARS);
  const text = body ? `${input.lessonTitle}\n\n${body}` : '';
  const hash = createHash('sha256').update(body).digest('hex');

  return { text, hash };
}

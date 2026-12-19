import { createHash } from 'node:crypto';

import { htmlToMarkdown } from '@api/utils/html-to-markdown';
import { listAgentLessonBlocks } from '@cio/core/services/agent/lesson-blocks';
import type { TLocale } from '@cio/db/types';

/** The cap the service is told about; a longer lesson is trimmed before it is sent. */
export const LESSON_VIDEO_MAX_TEXT_CHARS = 12_000;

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
 * blocks reduced to their label.
 *
 * The cache key covers everything the video is built from: the organization, the lesson
 * id, the course title, the lesson title, the language and the body. Retitling a lesson
 * therefore produces a new video, and two lessons with identical bodies never share one.
 */
export async function buildLessonVideoSource(input: {
  organizationId: string;
  lessonId: string;
  lessonTitle: string;
  courseTitle: string;
  language: string;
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
  const hash = createHash('sha256')
    .update(
      [input.organizationId, input.lessonId, input.language, input.courseTitle, input.lessonTitle, body].join(
        '\n\u0000'
      )
    )
    .digest('hex');

  return { text, hash };
}

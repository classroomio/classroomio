import { describe, expect, it, vi } from 'vitest';

const { listWrittenLessonBlocks } = vi.hoisted(() => ({ listWrittenLessonBlocks: vi.fn() }));

vi.mock('@cio/core/services/agent/lesson-blocks', () => ({ listWrittenLessonBlocks }));

import { buildLessonVideoSource } from '@api/services/lesson-video/source';

const source = {
  organizationId: 'org-1',
  lessonId: 'lesson-1',
  lessonTitle: 'Leaves',
  courseTitle: 'Biology',
  language: 'en'
};

describe('the structured blocks of a lesson in its video source', () => {
  it('read as the words a student sees, without ids or addresses', async () => {
    listWrittenLessonBlocks.mockResolvedValue([
      { type: 'flashcards', data: { cards: [{ id: 'a', question: 'Why green?', answer: 'Chlorophyll.' }] } },
      {
        type: 'process',
        data: { steps: [{ id: 'b', heading: 'Absorb', body: 'Take in light.', imageUrl: 'https://media.test/1.png' }] }
      },
      { type: 'tabs', data: { align: 'left', tabs: [{ id: 'c', name: 'Roots', note: 'Take in water.' }] } },
      { type: 'accordion', data: { items: [{ id: 'f', title: 'Why roots?', body: 'They hold the plant.' }] } },
      { type: 'chart', data: { title: 'Growth', type: 'bar', points: [{ id: 'd', label: 'May', value: 12 }] } },
      {
        type: 'multiple_choice',
        data: { question: 'Which gas?', options: [{ id: 'e', text: 'Carbon dioxide' }], correctOptionId: 'e' }
      }
    ]);
    const { text } = await buildLessonVideoSource(source);

    expect(text).toBe(
      [
        'Leaves',
        'Why green?: Chlorophyll.',
        'Absorb: Take in light.',
        'Roots: Take in water.',
        'Why roots?: They hold the plant.',
        'Growth\nMay: 12',
        'Which gas?\nCarbon dioxide'
      ].join('\n\n')
    );
  });
});

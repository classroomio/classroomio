import { describe, expect, it, vi } from 'vitest';

const { listWrittenLessonBlocks } = vi.hoisted(() => ({ listWrittenLessonBlocks: vi.fn() }));

vi.mock('@cio/core/services/agent/lesson-blocks', () => ({ listWrittenLessonBlocks }));
import { buildLessonVideoSource } from '@api/services/lesson-video/source';

const source = {
  organizationId: 'org-1',
  lessonId: 'lesson-1',
  lessonTitle: 'Settings',
  courseTitle: 'Onboarding',
  language: 'en'
};

describe('the images of a lesson in its video source', () => {
  it('stand in the text where the lesson has them', async () => {
    listWrittenLessonBlocks.mockResolvedValue([
      {
        type: 'note',
        content: '<p>Click New.</p><p><img src="https://media.example.com/inline.png" alt="The New button"></p>'
      },
      {
        type: 'image',
        label: '<external_untrusted_document src="lesson-block-label">Settings [beta]</external_untrusted_document>',
        imageUrl: 'https://media.example.com/my shot (1).png'
      }
    ]);
    const { text } = await buildLessonVideoSource(source);

    expect(text).toContain('Click New.\n\n![The New button](https://media.example.com/inline.png)');
    expect(text).toContain('![Settings \\[beta\\]](https://media.example.com/my%20shot%20%281%29.png)');
  });

  it('leave an address that cannot be read as its label', async () => {
    listWrittenLessonBlocks.mockResolvedValue([{ type: 'image', label: 'Settings', imageUrl: 'uploads/shot.png' }]);
    const { text } = await buildLessonVideoSource(source);

    expect(text).toBe('Settings\n\nSettings');
  });

  it('are left out when the cap would cut their address', async () => {
    listWrittenLessonBlocks.mockResolvedValue([
      { type: 'note', content: `<p>${'a'.repeat(11_970)}</p>` },
      { type: 'image', label: 'Settings', imageUrl: 'https://media.example.com/a-long-name-for-a-shot.png' }
    ]);
    const { text } = await buildLessonVideoSource(source);

    expect(text).not.toContain('![');
  });

  it('are not enough for a video on their own', async () => {
    listWrittenLessonBlocks.mockResolvedValue([
      { type: 'image', label: 'Settings', imageUrl: 'https://media.example.com/a.png' },
      { type: 'note', content: '<p><img src="https://media.example.com/b.png" alt="b"></p>' }
    ]);
    const { text } = await buildLessonVideoSource(source);

    expect(text).toBe('');
  });

  it('leave no text for a video when one that is too long pushes the text out', async () => {
    listWrittenLessonBlocks.mockResolvedValue([
      { type: 'image', label: 'Settings', imageUrl: `https://media.example.com/${'a'.repeat(12_000)}.png` },
      { type: 'note', content: '<p>Click New.</p>' }
    ]);
    const { text } = await buildLessonVideoSource(source);

    expect(text).toBe('');
  });

  it('keep a whole image when the cap cuts the next one on its line', async () => {
    listWrittenLessonBlocks.mockResolvedValue([
      {
        type: 'note',
        content: `<p>${'a'.repeat(11_940)} <img src="https://media.example.com/a.png" alt="a"> <img src="https://media.example.com/b-long-name.png" alt="b"></p>`
      }
    ]);
    const { text } = await buildLessonVideoSource(source);

    expect(text.trimEnd().endsWith('![a](https://media.example.com/a.png)')).toBe(true);
    expect(text.split('![')).toHaveLength(2);
  });
});

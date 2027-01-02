import { beforeEach, describe, expect, it, vi } from 'vitest';

const blockMocks = vi.hoisted(() => ({ getKbPageBlocks: vi.fn() }));

vi.mock('@cio/core/services/block/kb-page-block', () => ({
  KB_PAGE_BLOCK_LOCALE: 'en',
  getKbPageBlocks: blockMocks.getKbPageBlocks
}));

import { loadReaderKbBlocks } from '@api/services/kb/public-kb-page';

const threadId = '2b0c6c0e-6f7a-4f5e-9d1b-2f0c8b0c9a11';

function noteBlock(content: string) {
  return { id: 'block-1', type: 'note', position: 'a0', version: 1, data: {}, contents: { en: content } };
}

describe('loadReaderKbBlocks', () => {
  beforeEach(() => {
    blockMocks.getKbPageBlocks.mockReset();
  });

  it('removes inline comment marks and their thread ids from the HTML readers get', async () => {
    blockMocks.getKbPageBlocks.mockResolvedValue([
      noteBlock(
        `<p>Review <span data-kb-page-comment="${threadId}" class="kb-page-comment-mark">completion <strong>rates</strong></span> weekly.</p>`
      )
    ]);

    const [block] = await loadReaderKbBlocks('org-1', 'member', 'page-1');

    expect(block.content).toBe('<p>Review completion <strong>rates</strong> weekly.</p>');
    expect(block.content).not.toContain(threadId);
    expect(block.content).not.toContain('data-kb-page-comment');
  });

  it('leaves content without comment marks unchanged', async () => {
    blockMocks.getKbPageBlocks.mockResolvedValue([noteBlock('<p>Plain <em>text</em></p>')]);

    const [block] = await loadReaderKbBlocks('org-1', 'member', 'page-1');

    expect(block.content).toBe('<p>Plain <em>text</em></p>');
  });
});

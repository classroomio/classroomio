// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import initEditor from '@cio/ui/custom/editor/editor';
import { createTableOfContentsExtensions } from '@cio/ui/custom/editor/extensions/table-of-contents';

type TestEditor = ReturnType<typeof initEditor>;

const NoopComponent = (() => {}) as never;

let editor: TestEditor | null = null;

function openEditor(content: string, onUpdate: () => void) {
  const element = document.createElement('div');
  document.body.append(element);
  editor = initEditor(element, content, createTableOfContentsExtensions(NoopComponent), { onUpdate });

  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('editor heading anchors', () => {
  it('keeps the saved anchor and does not report a change when a heading saved with only an id is opened', () => {
    const onUpdate = vi.fn();
    const opened = openEditor('<h2 id="saved-anchor">Install</h2><p>Run it.</p>', onUpdate);

    expect(onUpdate).not.toHaveBeenCalled();
    expect(opened.getHTML()).toContain('id="saved-anchor"');
    expect(opened.getHTML()).toContain('data-toc-id="saved-anchor"');
  });

  it('opens its own saved output without a change', () => {
    const first = openEditor('<h2>Install</h2><p>Run it.</p>', vi.fn());
    const saved = first.getHTML();
    first.destroy();

    const onUpdate = vi.fn();
    const reopened = openEditor(saved, onUpdate);

    expect(onUpdate).not.toHaveBeenCalled();
    expect(reopened.getHTML()).toBe(saved);
  });
});

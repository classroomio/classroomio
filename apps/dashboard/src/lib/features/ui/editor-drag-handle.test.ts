// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initEditor from '@cio/ui/custom/editor/editor';
import { DragHandlePlugin } from '@cio/ui/custom/editor/extensions/drag-handle';

const EDITOR_RIGHT = 700;

let editor: ReturnType<typeof initEditor>;
let editorElement: HTMLElement;
let elementUnderPointer: Element | null;
const onMouseMove = vi.fn();

function openEditor(content: string) {
  editorElement = document.createElement('div');
  document.body.append(editorElement);
  editor = initEditor(editorElement, content, []);
  editor.registerPlugin(
    DragHandlePlugin({
      pluginKey: 'testDragHandle',
      dragHandleWidth: 20,
      scrollTreshold: 100,
      excludedTags: ['pre', 'code', 'table p'],
      customNodes: [],
      onMouseMove
    })
  );
  vi.spyOn(editor.view, 'posAtCoords').mockReturnValue(null);
  vi.spyOn(editor.view.dom, 'getBoundingClientRect').mockReturnValue({ right: EDITOR_RIGHT } as DOMRect);
}

function hover(selector: string | null, clientX = 100) {
  elementUnderPointer = selector ? editorElement.querySelector(selector) : null;
  editor.view.dom.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX, clientY: 10 }));
}

function isHandleVisible() {
  return !editorElement.querySelector('.drag-handle')!.classList.contains('hide');
}

beforeEach(() => {
  elementUnderPointer = null;
  onMouseMove.mockClear();
  document.elementsFromPoint = vi.fn((x: number) =>
    elementUnderPointer && x < EDITOR_RIGHT ? [elementUnderPointer, editor.view.dom] : [editor.view.dom]
  );
});

afterEach(() => {
  editor.destroy();
  editorElement.remove();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'elementsFromPoint');
});

describe('editor drag handle', () => {
  it('moves to the next block after a gap and reports that block', () => {
    openEditor('<p>one</p><p>two</p>');
    const [first, second] = editorElement.querySelectorAll('p');
    vi.spyOn(first, 'getBoundingClientRect').mockReturnValue({ top: 0, left: 40 } as DOMRect);
    vi.spyOn(second, 'getBoundingClientRect').mockReturnValue({ top: 44, left: 40 } as DOMRect);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      lineHeight: '28px',
      fontSize: '16px',
      paddingTop: '0px'
    } as CSSStyleDeclaration);
    const secondPosition = editor.state.doc.child(0).nodeSize;
    vi.spyOn(editor.view, 'posAtCoords').mockImplementation(({ top }) => {
      const inside = top < 44 ? 0 : secondPosition;

      return { pos: inside + 1, inside };
    });
    const handle = editorElement.querySelector<HTMLElement>('.drag-handle')!;

    hover('p:first-child');
    const firstTop = parseFloat(handle.style.top);
    expect(firstTop).toBe(2);
    expect(onMouseMove).toHaveBeenLastCalledWith({ node: editor.state.doc.child(0), pos: 0 });

    hover(null);
    expect(parseFloat(handle.style.top)).toBe(firstTop);
    expect(onMouseMove).toHaveBeenCalledTimes(1);

    hover('p:nth-child(2)');
    expect(parseFloat(handle.style.top)).toBe(firstTop + 44);
    expect(onMouseMove).toHaveBeenLastCalledWith({ node: editor.state.doc.child(1), pos: secondPosition });
  });

  it('stays visible in the gap between two paragraphs', () => {
    openEditor('<p>one</p><p>two</p>');
    hover('p');
    expect(isHandleVisible()).toBe(true);

    hover(null);
    expect(isHandleVisible()).toBe(true);
  });

  it('stays visible in the gap between two list items', () => {
    openEditor('<ul><li><p>one</p></li><li><p>two</p></li></ul>');
    hover('li');
    hover('ul');

    expect(isHandleVisible()).toBe(true);
  });

  it('stays hidden in a gap when no block was hovered', () => {
    openEditor('<p>one</p><p>two</p>');
    hover(null);

    expect(isHandleVisible()).toBe(false);
  });

  it('shows at the right edge of a line', () => {
    openEditor('<p>one</p>');
    hover('p', EDITOR_RIGHT - 5);

    expect(isHandleVisible()).toBe(true);
  });

  it('hides over an excluded block and when the pointer leaves the editor', () => {
    openEditor('<p>one</p><table><tbody><tr><td><p>two</p><p>three</p></td></tr></tbody></table>');
    hover('p');
    hover('table p:last-child');
    expect(isHandleVisible()).toBe(false);

    hover('p');
    editor.view.dom.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
    expect(isHandleVisible()).toBe(false);
  });
});

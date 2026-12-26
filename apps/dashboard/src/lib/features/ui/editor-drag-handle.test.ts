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

function pointAt(element: Element, position: number) {
  elementUnderPointer = element;
  vi.spyOn(editor.view, 'posAtCoords').mockReturnValue({ pos: position + 1, inside: position });
}

function dispatchDrag(type: string, target: Element, coordinates = { clientX: 100, clientY: 10 }) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...coordinates });
  const transferred = new Map<string, string>();
  Object.defineProperty(event, 'dataTransfer', {
    value: {
      clearData: () => transferred.clear(),
      setData: (format: string, value: string) => transferred.set(format, value),
      getData: (format: string) => transferred.get(format) ?? '',
      setDragImage: vi.fn(),
      files: []
    }
  });
  target.dispatchEvent(event);

  return event;
}

describe('dragging a line by the handle', () => {
  it('starts inside a parent that cancels dragstart', () => {
    openEditor('<p>one</p><p>two</p>');
    editorElement.ondragstart = () => false;
    pointAt(editorElement.querySelector('p')!, 0);

    const dragStart = dispatchDrag('dragstart', editorElement.querySelector('.drag-handle')!);

    expect(dragStart.defaultPrevented).toBe(false);
    expect(editor.view.dragging?.slice.content.textBetween(0, 5)).toBe('one');
  });

  it('forgets the dragged line when the drag ends outside the editor', () => {
    openEditor('<p>one</p><p>two</p>');
    const handle = editorElement.querySelector('.drag-handle')!;
    pointAt(editorElement.querySelector('p')!, 0);
    dispatchDrag('dragstart', handle);
    dispatchDrag('dragend', handle);

    expect(editor.view.dragging).toBeNull();
  });

  it('keeps a numbered item in its own list when it is dropped on another item', () => {
    openEditor('<ol><li><p>one</p></li><li><p>two</p></li></ol>');
    const [firstItem, secondItem] = editorElement.querySelectorAll('li');
    pointAt(firstItem, 1);
    dispatchDrag('dragstart', editorElement.querySelector('.drag-handle')!);

    const endOfSecondItem = editor.state.doc.child(0).nodeSize - 3;
    vi.spyOn(editor.view, 'posAtCoords').mockReturnValue({ pos: endOfSecondItem, inside: endOfSecondItem - 4 });
    dispatchDrag('drop', secondItem);

    expect(editor.getHTML()).toContain('<ol><li><p>two</p></li><li><p>one</p></li></ol>');
  });

  it('does not move a selected numbered item when something else is dropped', () => {
    openEditor('<ol><li><p>one</p></li></ol><p>end</p>');
    const handle = editorElement.querySelector('.drag-handle')!;
    pointAt(editorElement.querySelector('li')!, 1);
    dispatchDrag('dragstart', handle);
    dispatchDrag('dragend', handle);

    const endOfLastLine = editor.state.doc.content.size - 1;
    vi.spyOn(editor.view, 'posAtCoords').mockReturnValue({ pos: endOfLastLine, inside: endOfLastLine - 4 });
    dispatchDrag('drop', editorElement.querySelector(':scope p:last-child')!);

    expect(editor.getHTML()).toContain('<ol><li><p>one</p></li></ol><p>end</p>');
  });

  it('does not scroll on the final drag event at 0,0', () => {
    openEditor('<p>one</p>');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    dispatchDrag('drag', editorElement.querySelector('.drag-handle')!, { clientX: 0, clientY: 0 });

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe('editor drag handle', () => {
  it('hides when the pointer moves on to another editor', () => {
    openEditor('<p>one</p>');
    const otherEditor = document.createElement('div');
    otherEditor.className = 'tiptap';
    hover('p');
    editor.view.dom.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: otherEditor }));

    expect(isHandleVisible()).toBe(false);
  });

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

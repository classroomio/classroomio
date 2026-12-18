// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initEditor from '@cio/ui/custom/editor/editor';

type TestEditor = ReturnType<typeof initEditor>;

const TWO_LISTS = '<ul><li><p>A</p></li><li><p>B</p></li></ul><ul><li><p>C</p></li><li><p>D</p></li></ul><p>end</p>';
const NESTED_TASK_LIST =
  '<ul data-type="taskList"><li data-type="taskItem"><p>T1</p><ol><li><p>T2</p></li></ol></li></ul><p>end</p>';
const TABLE = '<table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr></tbody></table><p>end</p>';
const TEXT_AND_RULE = `<p>${'long text '.repeat(10)}</p><hr><p>end</p>`;

let editor: TestEditor;
let editorElement: HTMLElement;

function openEditor(content: string) {
  editorElement = document.createElement('div');
  document.body.append(editorElement);
  editor = initEditor(editorElement, content, []);
}

function findPosition(matches: (node: TestEditor['state']['doc']) => boolean): number {
  let position = -1;
  editor.state.doc.descendants((node, nodePosition) => {
    if (position === -1 && matches(node)) position = nodePosition;
  });

  return position;
}

function waitForNewUndoStep() {
  vi.advanceTimersByTime(1000);
}

function hoverRightEdge(cellText: string): unknown[] {
  const cell = [...editorElement.querySelectorAll('td')].find((element) => element.textContent === cellText)!;
  const insideCell = findPosition((node) => node.text === cellText);
  const cellBounds = { left: 0, right: 100, top: 0, bottom: 20, width: 100, height: 20 } as DOMRect;
  vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue(cellBounds);
  vi.spyOn(editor.view, 'posAtCoords').mockReturnValue({ pos: insideCell, inside: insideCell });

  const uncaughtErrors: unknown[] = [];
  const collectError = (event: ErrorEvent) => {
    event.preventDefault();
    uncaughtErrors.push(event.error);
  };
  window.addEventListener('error', collectError);
  cell.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 99, clientY: 10 }));
  window.removeEventListener('error', collectError);

  return uncaughtErrors;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  editor.destroy();
  editorElement.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('undo in lists', () => {
  it('restores two adjacent lists and the edits before them', () => {
    openEditor(TWO_LISTS);
    const original = editor.getHTML();

    editor.commands.insertContentAt(3, 'typed');
    const afterTyping = editor.getHTML();
    waitForNewUndoStep();
    const deleteFrom = findPosition((node) => node.text === 'B');
    const deleteTo = findPosition((node) => node.text === 'D');
    editor.commands.deleteRange({ from: deleteFrom, to: deleteTo });
    waitForNewUndoStep();

    editor.commands.undo();
    expect(editor.getHTML()).toBe(afterTyping);

    editor.commands.undo();
    expect(editor.getHTML()).toBe(original);
  });

  it('does not throw when undoing edits made around adjacent lists', () => {
    openEditor(TWO_LISTS);
    const original = editor.getHTML();

    editor.commands.deleteRange({ from: 20, to: 21 });
    waitForNewUndoStep();
    editor.commands.deleteRange({ from: 1, to: 26 });
    waitForNewUndoStep();

    expect(() => {
      editor.commands.undo();
      editor.commands.undo();
    }).not.toThrow();
    expect(editor.getHTML()).toBe(original);
  });

  it('restores a list nested in a task list', () => {
    openEditor(NESTED_TASK_LIST);
    const original = editor.getHTML();

    editor.commands.setTextSelection(findPosition((node) => node.text === 'T2'));
    editor.commands.clearNodes();
    expect(editor.getHTML()).not.toBe(original);

    editor.commands.undo();
    expect(editor.getHTML()).toBe(original);
  });

  it('still joins adjacent lists on an ordinary edit', () => {
    openEditor('<ul><li><p>A</p></li></ul><p>mid</p><ul><li><p>B</p></li></ul><p>end</p>');

    const paragraph = findPosition((node) => node.text === 'mid') - 1;
    editor.commands.deleteRange({ from: paragraph, to: paragraph + 5 });

    expect(editor.getHTML().match(/<ul/g)).toHaveLength(1);
  });
});

describe('hovering table cells', () => {
  it.each(['colspan', 'rowspan'])('does not throw on a saved table with %s="0"', (attribute) => {
    openEditor(TABLE.replace('<td><p>b', `<td ${attribute}="0"><p>b`));

    expect(hoverRightEdge('b')).toEqual([]);
    expect(editorElement.querySelector('.column-resize-handle')).not.toBeNull();
  });

  it('shows no resize handle for a cell the table map does not contain', () => {
    openEditor(TABLE);
    const cellPosition = findPosition((node) => node.type.name === 'tableCell' && node.textContent === 'b');
    const brokenCell = editor.state.tr.setNodeAttribute(cellPosition, 'colspan', 0);
    editor.view.dispatch(brokenCell);

    expect(hoverRightEdge('b')).toEqual([]);
    expect(editorElement.querySelector('.column-resize-handle')).toBeNull();
  });

  it('still shows the resize handle on a valid table', () => {
    openEditor(TABLE);

    expect(hoverRightEdge('a')).toEqual([]);

    expect(editorElement.querySelector('.column-resize-handle')).not.toBeNull();
  });
});

describe('dragging a block', () => {
  it('does not throw when the document gets shorter during the drag', () => {
    openEditor(TEXT_AND_RULE);
    const rulePosition = findPosition((node) => node.type.name === 'horizontalRule');
    editor.commands.setNodeSelection(rulePosition);
    const { selection } = editor.state;
    Object.assign(editor.view, { dragging: { slice: selection.content(), move: true, node: selection } });

    expect(() => editor.commands.clearContent()).not.toThrow();
  });
});

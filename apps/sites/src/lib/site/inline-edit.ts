import {
  SITE_INLINE_EDIT_TARGETS,
  domToInlineText,
  domToRichHtml,
  inlineTextToHtml
} from '@cio/ui/custom/site-builder/inline-edit';

const COPIED_STYLES = [
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'color',
  'background-image',
  'background-clip',
  '-webkit-background-clip',
  '-webkit-text-fill-color',
  'padding-bottom'
] as const;

export interface InlineEditTarget {
  blockId: string;
  prop: string;
  mode: 'inline' | 'rich';
  element: HTMLElement;
}

/**
 * Finds the in-place editable text under a double-click: a heading's title or a rich-text block's body.
 */
export function findInlineEditTarget(eventTarget: EventTarget | null): InlineEditTarget | null {
  const nodeElement = (eventTarget as Element | null)?.closest<HTMLElement>('[data-node-kind="block"]');
  const config = nodeElement?.dataset.nodeType ? SITE_INLINE_EDIT_TARGETS[nodeElement.dataset.nodeType] : undefined;

  if (!nodeElement?.dataset.nodeId || !config) return null;

  const text = nodeElement.querySelector<HTMLElement>(config.selector);
  const element = config.mode === 'rich' ? (text?.parentElement ?? null) : text;

  if (!element) return null;

  return { blockId: nodeElement.dataset.nodeId, prop: config.prop, mode: config.mode, element };
}

/**
 * Lays a contenteditable box over the target, styled like it, and hides the original while the author types. Enter
 * (Cmd/Ctrl+Enter for rich text) or leaving the box commits; Escape cancels. Returns a function that ends the edit
 * without committing.
 */
export function startInlineEdit(
  target: InlineEditTarget,
  storedValue: string,
  onCommit: (value: string) => void
): () => void {
  const ownerDocument = target.element.ownerDocument;
  const rect = target.element.getBoundingClientRect();
  const computed = getComputedStyle(target.element);
  const editor = ownerDocument.createElement('div');
  let isFinished = false;

  for (const property of COPIED_STYLES) editor.style.setProperty(property, computed.getPropertyValue(property));

  Object.assign(editor.style, {
    position: 'absolute',
    top: `${rect.top + window.scrollY}px`,
    left: `${rect.left + window.scrollX}px`,
    width: `${rect.width}px`,
    minHeight: `${rect.height}px`,
    zIndex: '2147483000',
    outline: '2px solid var(--landing-accent, #2563eb)',
    outlineOffset: '2px',
    backgroundColor: 'transparent',
    caretColor: 'var(--landing-fg, currentColor)'
  });
  editor.contentEditable = 'true';
  editor.setAttribute('role', 'textbox');
  editor.setAttribute('aria-multiline', String(target.mode === 'rich'));
  editor.innerHTML = target.mode === 'inline' ? inlineTextToHtml(storedValue) : storedValue;

  function finish(shouldCommit: boolean) {
    if (isFinished) return;

    isFinished = true;

    const value = target.mode === 'inline' ? domToInlineText(editor) : domToRichHtml(editor);

    editor.remove();
    target.element.style.visibility = '';

    if (shouldCommit && value !== storedValue) onCommit(value);
  }

  editor.addEventListener('keydown', (event) => {
    event.stopPropagation();

    if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);

      return;
    }

    if (event.key === 'Enter' && (target.mode === 'inline' || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      finish(true);
    }
  });
  editor.addEventListener('click', (event) => event.stopPropagation());
  editor.addEventListener('blur', () => finish(true));

  target.element.style.visibility = 'hidden';
  ownerDocument.body.append(editor);
  editor.focus();

  const selection = window.getSelection();
  const range = ownerDocument.createRange();

  range.selectNodeContents(editor);
  selection?.removeAllRanges();
  selection?.addRange(range);

  return () => finish(false);
}

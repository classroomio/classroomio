import { SIDEBAR_KEYBOARD_SHORTCUT } from './constants';

function isEditableTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLElement) {
    if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
      return true;
    }
  }

  return target instanceof Element && Boolean(target.closest('[contenteditable]:not([contenteditable="false"])'));
}

/**
 * Whether a window `keydown` is Cmd/Ctrl+B outside an editable field. Accepts any `Event`,
 * because browser autofill dispatches `keydown` events that carry no keyboard fields.
 */
export function isSidebarShortcut(event: Event): boolean {
  if (event.defaultPrevented) return false;

  const { key, metaKey, ctrlKey } = event as Partial<KeyboardEvent>;
  if (!(metaKey || ctrlKey) || typeof key !== 'string') return false;

  return key.toLowerCase() === SIDEBAR_KEYBOARD_SHORTCUT && !isEditableTarget(event.target);
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isSidebarShortcut } from '@cio/ui/base/sidebar/shortcut';

class FakeElement {
  editableAncestor = false;

  closest() {
    return this.editableAncestor ? this : null;
  }
}

class FakeHTMLElement extends FakeElement {
  constructor(
    public tagName = 'DIV',
    public isContentEditable = false
  ) {
    super();
  }
}

type KeydownInit = {
  key?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  target?: FakeElement;
};

function keydown({ target, ...fields }: KeydownInit = {}): Event {
  const event = Object.assign(new Event('keydown', { cancelable: true }), fields);
  if (target) Object.defineProperty(event, 'target', { value: target });

  return event;
}

describe('isSidebarShortcut', () => {
  beforeEach(() => {
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('HTMLElement', FakeHTMLElement);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ignores a keydown that carries no key, as browser autofill dispatches', () => {
    expect(isSidebarShortcut(new Event('keydown'))).toBe(false);
    expect(isSidebarShortcut(keydown({ target: new FakeHTMLElement('INPUT') }))).toBe(false);
    expect(isSidebarShortcut(keydown({ metaKey: true }))).toBe(false);
    expect(isSidebarShortcut(keydown({ ctrlKey: true, target: new FakeHTMLElement('INPUT') }))).toBe(false);
  });

  it('matches Cmd+B and Ctrl+B in either case', () => {
    expect(isSidebarShortcut(keydown({ key: 'b', metaKey: true }))).toBe(true);
    expect(isSidebarShortcut(keydown({ key: 'b', ctrlKey: true }))).toBe(true);
    expect(isSidebarShortcut(keydown({ key: 'B', metaKey: true }))).toBe(true);
  });

  it('ignores B without a modifier and other keys with a modifier', () => {
    expect(isSidebarShortcut(keydown({ key: 'b' }))).toBe(false);
    expect(isSidebarShortcut(keydown({ key: 'k', metaKey: true }))).toBe(false);
  });

  it('ignores an event another handler already prevented', () => {
    const event = keydown({ key: 'b', metaKey: true });
    event.preventDefault();

    expect(isSidebarShortcut(event)).toBe(false);
  });

  it('ignores the shortcut while the user types in an editable field', () => {
    const editableAncestorChild = new FakeHTMLElement('SPAN');
    editableAncestorChild.editableAncestor = true;

    expect(isSidebarShortcut(keydown({ key: 'b', metaKey: true, target: new FakeHTMLElement('INPUT') }))).toBe(false);
    expect(isSidebarShortcut(keydown({ key: 'b', metaKey: true, target: new FakeHTMLElement('TEXTAREA') }))).toBe(
      false
    );
    expect(isSidebarShortcut(keydown({ key: 'b', metaKey: true, target: new FakeHTMLElement('DIV', true) }))).toBe(
      false
    );
    expect(isSidebarShortcut(keydown({ key: 'b', metaKey: true, target: editableAncestorChild }))).toBe(false);
    expect(isSidebarShortcut(keydown({ key: 'b', metaKey: true, target: new FakeHTMLElement('BUTTON') }))).toBe(true);
  });
});

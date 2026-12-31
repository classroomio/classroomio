import { BubbleMenuView, type BubbleMenuPluginProps } from '@tiptap/extension-bubble-menu';
import type { EditorState } from '@tiptap/pm/state';
import { Plugin, PluginKey } from '@tiptap/pm/state';

// @tiptap/extension-bubble-menu 3.14 does not clear its timers on destroy and measures hidden menus.
class GuardedBubbleMenuView extends BubbleMenuView {
  private get isShown() {
    return this.element.style.visibility === 'visible';
  }

  override getShouldShow(oldState?: EditorState) {
    if (this.view.isDestroyed) return false;

    return super.getShouldShow(oldState);
  }

  override updatePosition() {
    if (this.view.isDestroyed || this.view.composing || !this.isShown) return;

    super.updatePosition();
  }

  override show() {
    const wasShown = this.isShown;

    super.show();

    if (!wasShown) {
      this.updatePosition();
    }
  }
}

export function createGuardedBubbleMenuPlugin(options: BubbleMenuPluginProps) {
  const { pluginKey } = options;

  return new Plugin({
    key: typeof pluginKey === 'string' ? new PluginKey(pluginKey) : pluginKey,
    view: (view) => new GuardedBubbleMenuView({ view, ...options })
  });
}

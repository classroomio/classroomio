import type { MentionItem } from '@cio/ui/custom/mention-popover';
import type { TKbPageCommentAnchor } from '@cio/utils/validation/kb';
import type { KbPageCommentThread } from './types';

export interface KbPagePendingComposer {
  threadId: string;
  anchor: TKbPageCommentAnchor;
  draft: string;
}

interface KbPageCommentsBridgeHandlers {
  onSubmitPending?: () => void | Promise<void>;
  onCancelPending?: () => void;
  onResolveThread?: (thread: KbPageCommentThread) => void | Promise<void>;
  onReopenThread?: (thread: KbPageCommentThread) => void | Promise<void>;
  onRequestScroll?: (thread: KbPageCommentThread) => void;
  onSelectThread?: (threadId: string) => void;
}

class KbPageCommentsBridge {
  kbPageId = $state<string | null>(null);
  canComment = $state(false);
  currentUserId = $state<string | null>(null);
  mentionItems = $state<MentionItem[]>([]);
  activeThreadId = $state<string | null>(null);
  pendingComposer = $state<KbPagePendingComposer | null>(null);
  handlers = $state<KbPageCommentsBridgeHandlers>({});

  reset() {
    this.kbPageId = null;
    this.canComment = false;
    this.currentUserId = null;
    this.mentionItems = [];
    this.activeThreadId = null;
    this.pendingComposer = null;
    this.handlers = {};
  }

  bindEditorContext(context: {
    kbPageId: string;
    canComment: boolean;
    currentUserId: string | null;
    mentionItems: MentionItem[];
    handlers: KbPageCommentsBridgeHandlers;
  }) {
    this.kbPageId = context.kbPageId;
    this.canComment = context.canComment;
    this.currentUserId = context.currentUserId;
    this.mentionItems = context.mentionItems;
    this.handlers = context.handlers;
  }
}

export const kbPageCommentsBridge = new KbPageCommentsBridge();

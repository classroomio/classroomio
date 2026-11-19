import {
  SITE_PREVIEW_TO_EDITOR_TYPES,
  type TSiteEditorToPreviewMessage,
  type TSitePreviewToEditorMessage
} from '@cio/utils/validation/site';

export type CanvasBridgeHandlers = {
  onReady: () => void;
  onNodeClick: (nodeId: string) => void;
  onNodeHover: (nodeId: string | null) => void;
  onInlineEdit: (nodeId: string, prop: string, value: string) => void;
  onDropTarget: (parentId: string, index: number) => void;
};

function isPreviewMessage(data: unknown): data is TSitePreviewToEditorMessage {
  if (typeof data !== 'object' || data === null || !('type' in data)) return false;

  return (SITE_PREVIEW_TO_EDITOR_TYPES as readonly unknown[]).includes((data as { type: unknown }).type);
}

/**
 * Editor side of the postMessage bridge to the preview iframe. Both directions accept only same-origin messages from
 * the iframe's own window. Returns a sender and a function that detaches the listener.
 */
export function createCanvasBridge(iframe: HTMLIFrameElement, handlers: CanvasBridgeHandlers) {
  function handleMessage(event: MessageEvent) {
    if (event.origin !== location.origin || event.source !== iframe.contentWindow) return;

    if (!isPreviewMessage(event.data)) return;

    const message = event.data;

    if (message.type === 'ready') handlers.onReady();
    else if (message.type === 'node:click') handlers.onNodeClick(message.nodeId);
    else if (message.type === 'node:hover') handlers.onNodeHover(message.nodeId);
    else if (message.type === 'inline-edit') handlers.onInlineEdit(message.nodeId, message.prop, message.value);
    else handlers.onDropTarget(message.parentId, message.index);
  }

  window.addEventListener('message', handleMessage);

  return {
    send(message: TSiteEditorToPreviewMessage) {
      iframe.contentWindow?.postMessage(message, location.origin);
    },
    destroy() {
      window.removeEventListener('message', handleMessage);
    }
  };
}

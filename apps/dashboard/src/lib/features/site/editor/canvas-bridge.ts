import {
  createSitePreviewMessage,
  ZSitePreviewOutboundMessage,
  type TSitePreviewInboundMessage
} from '@cio/utils/validation/site';

export type CanvasBridgeHandlers = {
  onReady: () => void;
  onNodeClick: (nodeId: string | null) => void;
  onNodeHover: (nodeId: string | null) => void;
  onSelectionRect?: (nodeId: string, rect: { top: number; left: number; width: number; height: number } | null) => void;
  onInlineCommit?: (nodeId: string, prop: string, value: string) => void;
};

type InboundPayload = TSitePreviewInboundMessage extends infer TMessage
  ? TMessage extends unknown
    ? Omit<TMessage, 'channel' | 'version'>
    : never
  : never;

/**
 * Editor side of the postMessage bridge to the preview iframe. Accepts only messages from the iframe's own window
 * and origin, and returns a sender and a function that detaches the listener.
 */
export function createCanvasBridge(iframe: HTMLIFrameElement, previewOrigin: string, handlers: CanvasBridgeHandlers) {
  function handleMessage(event: MessageEvent) {
    if (event.origin !== previewOrigin || event.source !== iframe.contentWindow) return;

    const parsed = ZSitePreviewOutboundMessage.safeParse(event.data);
    if (!parsed.success) return;

    const message = parsed.data;

    if (message.type === 'ready') handlers.onReady();
    else if (message.type === 'node:select') handlers.onNodeClick(message.id);
    else if (message.type === 'node:hover') handlers.onNodeHover(message.id);
    else if (message.type === 'selection:rect') handlers.onSelectionRect?.(message.id, message.rect);
    else if (message.type === 'inline:commit') handlers.onInlineCommit?.(message.id, message.prop, message.value);
  }

  window.addEventListener('message', handleMessage);

  return {
    send(message: InboundPayload) {
      iframe.contentWindow?.postMessage(createSitePreviewMessage(message), previewOrigin);
    },
    destroy() {
      window.removeEventListener('message', handleMessage);
    }
  };
}

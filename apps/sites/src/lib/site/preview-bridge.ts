import {
  ZSitePreviewInboundMessage,
  createSitePreviewMessage,
  type TSitePreviewInboundMessage,
  type TSitePreviewOutboundMessage
} from '@cio/utils/validation/site';

interface PreviewBridgeOptions {
  allowedOrigins: string[];
  onMessage: (message: TSitePreviewInboundMessage) => void;
}

type OutboundInput = TSitePreviewOutboundMessage extends infer TMessage
  ? TMessage extends { channel: unknown; version: unknown }
    ? Omit<TMessage, 'channel' | 'version'>
    : never
  : never;

/**
 * The preview side of the editor bridge. It accepts a message only from the parent window and only from an allowed
 * origin, validates it against the shared contract, and posts to the allowed origins rather than to `*`.
 */
export function createPreviewBridge({ allowedOrigins, onMessage }: PreviewBridgeOptions) {
  function handleMessage(event: MessageEvent) {
    if (event.source !== window.parent || !allowedOrigins.includes(event.origin)) return;

    const parsed = ZSitePreviewInboundMessage.safeParse(event.data);

    if (parsed.success) onMessage(parsed.data);
  }

  window.addEventListener('message', handleMessage);

  return {
    post(message: OutboundInput) {
      if (window.parent === window) return;

      for (const origin of allowedOrigins) window.parent.postMessage(createSitePreviewMessage(message), origin);
    },
    destroy() {
      window.removeEventListener('message', handleMessage);
    }
  };
}

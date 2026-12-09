import * as z from 'zod';

import { ZSiteChrome } from './chrome';
import { ZSitePageDocument } from './document';
import { ZSiteTheme } from './theme';

export const SITE_PREVIEW_BRIDGE_CHANNEL = 'cio-site-preview';
export const SITE_PREVIEW_BRIDGE_VERSION = 1;

const ZBridgeEnvelope = z.object({
  channel: z.literal(SITE_PREVIEW_BRIDGE_CHANNEL),
  version: z.literal(SITE_PREVIEW_BRIDGE_VERSION)
});

const ZSiteNodeKind = z.enum(['section', 'column', 'block', 'chrome']);

const ZNodeRect = z.object({ top: z.number(), left: z.number(), width: z.number(), height: z.number() });

/**
 * Messages the editor posts into the preview iframe. `data` is the resolved data-block payload keyed by block id,
 * in the shape `GET /org-site/site/preview` returns it; omit it to keep the data the preview already holds. `locks`
 * lists the nodes the author locked, so the preview does not start an in-place edit inside one.
 */
export const ZSitePreviewInboundMessage = z.discriminatedUnion('type', [
  ZBridgeEnvelope.extend({
    type: z.literal('draft:update'),
    document: ZSitePageDocument,
    chrome: ZSiteChrome.optional(),
    theme: ZSiteTheme.optional(),
    data: z.record(z.string(), z.unknown()).optional()
  }),
  ZBridgeEnvelope.extend({ type: z.literal('draft:reload') }),
  ZBridgeEnvelope.extend({ type: z.literal('select'), id: z.string().nullable() }),
  ZBridgeEnvelope.extend({ type: z.literal('hover'), id: z.string().nullable() }),
  ZBridgeEnvelope.extend({ type: z.literal('locks'), ids: z.array(z.string()).max(2000) })
]);
export type TSitePreviewInboundMessage = z.infer<typeof ZSitePreviewInboundMessage>;

/**
 * Messages the preview posts to its parent window. `ready` is sent once the bridge listens, so the editor can send
 * its first `draft:update`. `inline:commit` carries text the author edited in place on the canvas.
 */
export const ZSitePreviewOutboundMessage = z.discriminatedUnion('type', [
  ZBridgeEnvelope.extend({ type: z.literal('ready'), pageId: z.string() }),
  ZBridgeEnvelope.extend({ type: z.literal('node:select'), id: z.string().nullable(), kind: ZSiteNodeKind.nullable() }),
  ZBridgeEnvelope.extend({ type: z.literal('node:hover'), id: z.string().nullable() }),
  ZBridgeEnvelope.extend({ type: z.literal('selection:rect'), id: z.string(), rect: ZNodeRect.nullable() }),
  ZBridgeEnvelope.extend({
    type: z.literal('inline:commit'),
    id: z.string(),
    prop: z.string().min(1).max(40),
    value: z.string().max(100_000)
  })
]);
export type TSitePreviewOutboundMessage = z.infer<typeof ZSitePreviewOutboundMessage>;

export function createSitePreviewMessage<TMessage extends { type: string }>(
  message: TMessage
): TMessage & { channel: typeof SITE_PREVIEW_BRIDGE_CHANNEL; version: typeof SITE_PREVIEW_BRIDGE_VERSION } {
  return { ...message, channel: SITE_PREVIEW_BRIDGE_CHANNEL, version: SITE_PREVIEW_BRIDGE_VERSION };
}

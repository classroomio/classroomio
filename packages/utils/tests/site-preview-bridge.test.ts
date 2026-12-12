import { describe, expect, it } from 'vitest';

import {
  SITE_PREVIEW_BRIDGE_CHANNEL,
  ZSitePreviewInboundMessage,
  ZSitePreviewOutboundMessage,
  createSitePreviewMessage
} from '../src/validation/site';

describe('site preview bridge', () => {
  it('wraps a message with the channel and version', () => {
    const message = createSitePreviewMessage({ type: 'select' as const, id: 'a' });

    expect(message.channel).toBe(SITE_PREVIEW_BRIDGE_CHANNEL);
    expect(ZSitePreviewInboundMessage.safeParse(message).success).toBe(true);
  });

  it('rejects messages from another channel or with an unknown type', () => {
    expect(ZSitePreviewInboundMessage.safeParse({ type: 'select', id: 'a' }).success).toBe(false);
    expect(
      ZSitePreviewInboundMessage.safeParse({ channel: 'other', version: 1, type: 'select', id: 'a' }).success
    ).toBe(false);
    expect(ZSitePreviewInboundMessage.safeParse(createSitePreviewMessage({ type: 'unknown' })).success).toBe(false);
  });

  it('accepts a draft update only with a valid document', () => {
    const valid = createSitePreviewMessage({ type: 'draft:update' as const, document: { version: 1, sections: [] } });
    const invalid = createSitePreviewMessage({ type: 'draft:update' as const, document: { version: 1 } });

    expect(ZSitePreviewInboundMessage.safeParse(valid).success).toBe(true);
    expect(ZSitePreviewInboundMessage.safeParse(invalid).success).toBe(false);
  });

  it('validates what the preview reports back', () => {
    const ready = createSitePreviewMessage({ type: 'ready' as const, pageId: 'p' });
    const select = createSitePreviewMessage({ type: 'node:select' as const, id: 'b1', kind: 'block' as const });
    const badKind = createSitePreviewMessage({ type: 'node:select' as const, id: 'b1', kind: 'page' });

    expect(ZSitePreviewOutboundMessage.safeParse(ready).success).toBe(true);
    expect(ZSitePreviewOutboundMessage.safeParse(select).success).toBe(true);
    expect(ZSitePreviewOutboundMessage.safeParse(badKind).success).toBe(false);
  });
});

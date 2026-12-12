import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SITE_PREVIEW_BRIDGE_CHANNEL, SITE_PREVIEW_BRIDGE_VERSION } from '@cio/utils/validation/site';

import { frameAncestorsPolicy } from '../server/csp';
import { createPreviewBridge } from './preview-bridge';

const ADMIN_ORIGIN = 'https://app.example.com';
const envelope = { channel: SITE_PREVIEW_BRIDGE_CHANNEL, version: SITE_PREVIEW_BRIDGE_VERSION };

describe('createPreviewBridge', () => {
  const parent = { postMessage: vi.fn() };
  let dispatch: (event: Partial<MessageEvent>) => void;

  beforeEach(() => {
    parent.postMessage.mockClear();

    const listeners: Array<(event: MessageEvent) => void> = [];

    vi.stubGlobal('window', {
      parent,
      addEventListener: (_type: string, listener: (event: MessageEvent) => void) => listeners.push(listener),
      removeEventListener: vi.fn()
    });
    dispatch = (event) => listeners.forEach((listener) => listener(event as MessageEvent));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('accepts a message from the parent window at the admin origin', () => {
    const onMessage = vi.fn();

    createPreviewBridge({ allowedOrigins: [ADMIN_ORIGIN], onMessage });
    dispatch({
      source: parent as unknown as Window,
      origin: ADMIN_ORIGIN,
      data: { ...envelope, type: 'draft:reload' }
    });

    expect(onMessage).toHaveBeenCalledWith({ ...envelope, type: 'draft:reload' });
  });

  it('ignores a message from any other origin', () => {
    const onMessage = vi.fn();

    createPreviewBridge({ allowedOrigins: [ADMIN_ORIGIN], onMessage });
    dispatch({
      source: parent as unknown as Window,
      origin: 'https://evil.example',
      data: { ...envelope, type: 'draft:reload' }
    });

    expect(onMessage).not.toHaveBeenCalled();
  });

  it('ignores a message that does not come from the parent window', () => {
    const onMessage = vi.fn();

    createPreviewBridge({ allowedOrigins: [ADMIN_ORIGIN], onMessage });
    dispatch({ source: {} as Window, origin: ADMIN_ORIGIN, data: { ...envelope, type: 'draft:reload' } });

    expect(onMessage).not.toHaveBeenCalled();
  });

  it('accepts nothing when no admin origin is configured', () => {
    const onMessage = vi.fn();

    createPreviewBridge({ allowedOrigins: [], onMessage });
    dispatch({
      source: parent as unknown as Window,
      origin: ADMIN_ORIGIN,
      data: { ...envelope, type: 'draft:reload' }
    });

    expect(onMessage).not.toHaveBeenCalled();
  });

  it('posts to the configured origins and never to a wildcard', () => {
    const bridge = createPreviewBridge({ allowedOrigins: [ADMIN_ORIGIN], onMessage: vi.fn() });

    bridge.post({ type: 'ready', pageId: 'page-1' });

    expect(parent.postMessage).toHaveBeenCalledTimes(1);
    expect(parent.postMessage).toHaveBeenCalledWith({ ...envelope, type: 'ready', pageId: 'page-1' }, ADMIN_ORIGIN);
  });
});

describe('frameAncestorsPolicy', () => {
  it('lets only the configured admin origins frame the preview', () => {
    expect(frameAncestorsPolicy(true, [ADMIN_ORIGIN])).toBe("frame-ancestors 'self' " + ADMIN_ORIGIN);
  });

  it('keeps every other page unframeable by other origins', () => {
    expect(frameAncestorsPolicy(false, [ADMIN_ORIGIN])).toBe("frame-ancestors 'self'");
  });
});

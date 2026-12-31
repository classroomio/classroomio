import { afterEach, describe, expect, it } from 'vitest';

import { announceOAuthConsentGranted, listenForOAuthConsentGranted } from './consent-channel';

const stopListeners: Array<() => void> = [];

function listen(onGranted: (organizationId: string) => void) {
  const stop = listenForOAuthConsentGranted(onGranted);
  stopListeners.push(stop);

  return stop;
}

function nextGrant(): Promise<string> {
  return new Promise((resolve) => listen(resolve));
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 50));
}

afterEach(() => {
  stopListeners.splice(0).forEach((stop) => stop());
});

describe('OAuth consent channel', () => {
  it('delivers the approved organization to other listeners', async () => {
    const granted = nextGrant();

    announceOAuthConsentGranted('org-1');

    await expect(granted).resolves.toBe('org-1');
  });

  it('ignores messages that are not approvals', async () => {
    const received: string[] = [];
    listen((organizationId) => received.push(organizationId));

    const sender = new BroadcastChannel('cio-oauth-consent');
    sender.postMessage({ type: 'denied', organizationId: 'org-1' });
    sender.postMessage({ type: 'granted', organizationId: 42 });
    sender.postMessage({ type: 'granted', organizationId: '' });
    sender.postMessage('granted');
    sender.close();
    await settle();

    expect(received).toEqual([]);
  });

  it('stops delivering once the listener stops', async () => {
    const received: string[] = [];
    const stop = listen((organizationId) => received.push(organizationId));

    stop();
    announceOAuthConsentGranted('org-1');
    await settle();

    expect(received).toEqual([]);
  });
});

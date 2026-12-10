import type { OAuthConsentGrantedMessage } from './types';

const OAUTH_CONSENT_CHANNEL = 'cio-oauth-consent';

function openConsentChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;

  return new BroadcastChannel(OAUTH_CONSENT_CHANNEL);
}

function readGrantedOrganizationId(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;

  const message = data as Partial<OAuthConsentGrantedMessage>;
  if (message.type !== 'granted' || typeof message.organizationId !== 'string') return null;

  return message.organizationId || null;
}

/**
 * Tells every other dashboard tab and window on this origin that an admin approved an OAuth app for the organization,
 * so pages listing its connections can reload them. Does nothing where `BroadcastChannel` is unavailable.
 */
export function announceOAuthConsentGranted(organizationId: string): void {
  const channel = openConsentChannel();
  if (!channel) return;

  const message: OAuthConsentGrantedMessage = { type: 'granted', organizationId };

  channel.postMessage(message);
  channel.close();
}

/**
 * Calls `onGranted` with the organization id each time another dashboard tab or window announces an approval.
 * Returns the function that stops listening.
 */
export function listenForOAuthConsentGranted(onGranted: (organizationId: string) => void): () => void {
  const channel = openConsentChannel();
  if (!channel) return () => {};

  channel.onmessage = (event: MessageEvent<unknown>) => {
    const organizationId = readGrantedOrganizationId(event.data);

    if (organizationId) onGranted(organizationId);
  };

  return () => channel.close();
}

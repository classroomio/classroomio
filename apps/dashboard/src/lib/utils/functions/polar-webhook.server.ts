import { Webhook, WebhookVerificationError } from 'standardwebhooks';
import type { PolarWebhookPayload } from '$lib/utils/types/polar';

const STANDARD_SECRET_PREFIX = 'whsec_';

/**
 * Candidate signing keys for a Polar webhook secret. Secrets created under the Standard Webhooks scheme sign with the
 * base64 payload after `whsec_`; older secrets sign with the UTF-8 bytes of the whole string.
 */
function getSigningKeys(secret: string): string[] {
  const legacyKey = Buffer.from(secret, 'utf-8').toString('base64');

  if (!secret.startsWith(STANDARD_SECRET_PREFIX)) return [legacyKey];

  return [secret, legacyKey];
}

function createWebhook(signingKey: string): Webhook | null {
  try {
    return new Webhook(signingKey);
  } catch {
    return null;
  }
}

/**
 * Verifies a Polar webhook signature and returns the raw event JSON, or null when no signing key matches.
 * The Polar SDK's `validateEvent` also schema-validates the body and rejects events
 * whose price shapes it does not know, so the payload is only signature-checked here.
 */
export function verifyPolarWebhook(
  body: string,
  headers: Record<string, string>,
  secret: string
): PolarWebhookPayload | null {
  for (const signingKey of getSigningKeys(secret)) {
    const webhook = createWebhook(signingKey);

    if (!webhook) continue;

    try {
      return webhook.verify(body, headers) as PolarWebhookPayload;
    } catch (error) {
      if (!(error instanceof WebhookVerificationError)) throw error;
    }
  }

  return null;
}

/**
 * Reads a Polar metadata value as trimmed text. Polar returns metadata exactly as it was stored, so a
 * value saved as a number comes back as a number. Anything that is not a string or a finite number reads as ''.
 */
export function readMetadataText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);

  return '';
}

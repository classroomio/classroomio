import {
  assertOutboundUrlShape,
  resolveOutboundTarget,
  type TOutboundTarget,
  type TOutboundUrlPolicy,
  type TOutboundUrlRules
} from '../../utils/outbound-url/guard';

export { isPrivateAddress } from '../../utils/outbound-url/address';

export type TWebhookUrlPolicy = TOutboundUrlPolicy;

export class WebhookUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebhookUrlError';
  }
}

const WEBHOOK_URL_RULES: TOutboundUrlRules = {
  subject: 'Payload URL',
  createError: (message) => new WebhookUrlError(message)
};

/**
 * Validates the URL shape without resolving DNS. Use {@link resolveWebhookTarget} before connecting.
 * Throws {@link WebhookUrlError} with a user-presentable message.
 */
export function assertWebhookUrlShape(rawUrl: string, policy: TWebhookUrlPolicy): URL {
  return assertOutboundUrlShape(rawUrl, policy, WEBHOOK_URL_RULES);
}

/**
 * Resolves the hostname and rejects it when any answer is a private address, returning
 * a vetted address to connect to so a later DNS change cannot redirect the request.
 */
export async function resolveWebhookTarget(url: URL, policy: TWebhookUrlPolicy): Promise<TOutboundTarget> {
  return resolveOutboundTarget(url, policy, WEBHOOK_URL_RULES);
}

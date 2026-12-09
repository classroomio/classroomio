import {
  findCreditPurchaseByOrderId,
  insertCreditPurchaseAndApplyBalance,
  refundCreditPurchaseByOrderId
} from '@cio/db/queries/agent';
import type { CreditPurchaseInput } from '@cio/db/queries/agent';
import { AppError } from '@api/utils/errors';

/**
 * Records a Polar token-pack purchase and adds the tokens to the organization balance.
 * Idempotent on `providerOrderId`. Reachable only with the server key; in the app the
 * signature-verifying Polar webhook is the only caller.
 */
export async function recordCreditPurchase(input: CreditPurchaseInput) {
  if (input.tokens <= 0) {
    throw new AppError('Tokens must be positive', 'INVALID_CREDIT_AMOUNT', 400);
  }

  const existing = await findCreditPurchaseByOrderId(input.providerOrderId);

  if (existing) {
    return existing;
  }

  return insertCreditPurchaseAndApplyBalance(input);
}

/**
 * Takes a refunded token pack's credits back. Idempotent: `refunded` is false for an unknown
 * order or one already refunded. Server key only, called by the Polar webhook.
 */
export async function refundCreditPurchase(providerOrderId: string) {
  const refunded = await refundCreditPurchaseByOrderId(providerOrderId);

  return { refunded: refunded !== null };
}

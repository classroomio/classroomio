import type { TAgentCreditPurchase, TAgentCreditRefund } from '@cio/utils/validation/agent';

import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import { getApiKeyHeaders, safeServerApi } from '$lib/utils/services/api/server';

type RecordPurchaseRequest = typeof classroomio.agent.credits.purchase.$post;
type RefundPurchaseRequest = typeof classroomio.agent.credits.refund.$post;
type RecordPurchaseSuccess = Extract<InferResponseType<RecordPurchaseRequest>, { success: true }>;

export class CreditPurchaseApiServer {
  /**
   * Record a token-pack purchase from the Polar webhook (server-side, API key auth).
   */
  static async recordPurchase(params: TAgentCreditPurchase) {
    const result = await safeServerApi<RecordPurchaseSuccess>(() =>
      classroomio.agent.credits.purchase.$post({ json: params }, getApiKeyHeaders())
    );

    if (!result.ok) {
      console.error('Error recording credit purchase (server):', result);
      return null;
    }

    return result.body.data;
  }

  /**
   * Take a refunded token pack's credits back (server-side, API key auth).
   */
  static async refundPurchase(params: TAgentCreditRefund) {
    const result = await safeServerApi<Extract<InferResponseType<RefundPurchaseRequest>, { success: true }>>(() =>
      classroomio.agent.credits.refund.$post({ json: params }, getApiKeyHeaders())
    );

    if (!result.ok) {
      console.error('Error refunding credit purchase (server):', result);
      return null;
    }

    return result.body.data;
  }
}

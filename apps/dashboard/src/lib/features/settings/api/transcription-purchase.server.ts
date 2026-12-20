import type { TTranscriptionPurchase, TTranscriptionRefund } from '@cio/utils/validation/organization';

import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import { getApiKeyHeaders, safeServerApi } from '$lib/utils/services/api/server';

type RecordPurchaseRequest = (typeof classroomio.organization.transcription)['purchase']['$post'];
type RefundPurchaseRequest = (typeof classroomio.organization.transcription)['refund']['$post'];
type RecordPurchaseSuccess = Extract<InferResponseType<RecordPurchaseRequest>, { success: true }>;
type RefundPurchaseSuccess = Extract<InferResponseType<RefundPurchaseRequest>, { success: true }>;

export class TranscriptionPurchaseApiServer {
  /** Records a paid transcription pack from the Polar webhook (server key auth). */
  static async recordPurchase(params: TTranscriptionPurchase) {
    const result = await safeServerApi<RecordPurchaseSuccess>(() =>
      classroomio.organization.transcription.purchase.$post({ json: params }, getApiKeyHeaders())
    );

    if (!result.ok) {
      console.error('Error recording transcription purchase (server):', result);
      return null;
    }

    return result.body.data;
  }

  /** Takes a refunded transcription pack's unspent minutes back (server key auth). */
  static async refundPurchase(params: TTranscriptionRefund) {
    const result = await safeServerApi<RefundPurchaseSuccess>(() =>
      classroomio.organization.transcription.refund.$post({ json: params }, getApiKeyHeaders())
    );

    if (!result.ok) {
      console.error('Error refunding transcription purchase (server):', result);
      return null;
    }

    return result.body.data;
  }
}

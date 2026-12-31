/**
 * Shapes of the Polar webhook JSON exactly as Polar sends it: snake_case, signature-checked but not SDK-parsed.
 * Only the fields the handlers read are typed.
 */
export interface PolarProductData {
  id: string;
  metadata?: Record<string, unknown> | null;
}

export interface SubscriptionData {
  id: string;
  status: string;
  modified_at?: string | null;
  seats?: number | null;
  current_period_end?: string | null;
  customer_id?: string;
  checkout_id?: string;
  product_id?: string;
  metadata?: {
    orgId?: string;
    orgSlug?: string;
    triggeredBy?: string | number;
    kind?: string;
  } | null;
  customer?: { email?: string | null } | null;
  product?: PolarProductData | null;
}

export type PolarBillingReason = 'purchase' | 'subscription_create' | 'subscription_cycle' | 'subscription_update';

export interface PolarOrderWebhookData {
  id: string;
  status?: string;
  billing_reason?: PolarBillingReason | string;
  net_amount?: number;
  total_amount?: number;
  currency?: string;
  subscription_id?: string | null;
  product_id?: string | null;
  product?: PolarProductData | null;
  metadata?: Record<string, string> | null;
  items?: Array<{ quantity?: number; amount?: number; proration?: boolean }>;
}

export interface PolarOrderWebhookPayload {
  type: 'order.paid' | 'order.created' | 'order.refunded';
  data: PolarOrderWebhookData;
}

export interface PolarSubscriptionWebhookPayload {
  type:
    | 'checkout.created'
    | 'checkout.updated'
    | 'subscription.created'
    | 'subscription.updated'
    | 'subscription.active'
    | 'subscription.uncanceled'
    | 'subscription.past_due'
    | 'subscription.revoked'
    | 'subscription.canceled';
  data: SubscriptionData;
}

export type PolarWebhookPayload =
  | PolarSubscriptionWebhookPayload
  | PolarOrderWebhookPayload
  | { type: string; data: Record<string, unknown> };

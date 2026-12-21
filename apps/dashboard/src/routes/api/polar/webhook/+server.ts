import { OrgAddonApiServer } from '$features/org/api/org-addon.server';
import { OrgPlanApiServer } from '$features/org/api/org-plan.server';
import { summarizePlanForLog } from '$features/org/utils/org-plan-utils';
import { Polar } from '@polar-sh/sdk';
import { CreditPurchaseApiServer } from '$features/agent/api/credit-purchase.server';
import { TranscriptionPurchaseApiServer } from '$features/settings/api/transcription-purchase.server';
import {
  EARLY_ADOPTER_CLAIM_CHECKOUT_KIND,
  TOKEN_PACK,
  getPlanForPolarProductId,
  getTranscriptionPackForProductId,
  isAddonProductId
} from '@cio/utils/plans';
import type { TCreateOrgPlan, TEarlyAdopterSubscriptionEvent } from '@cio/utils/validation/organization';
import type {
  PolarOrderWebhookData,
  PolarOrderWebhookPayload,
  PolarSubscriptionWebhookPayload,
  PolarWebhookPayload,
  SubscriptionData
} from '$lib/utils/types/polar';
import { readMetadataText, verifyPolarWebhook } from '$lib/utils/functions/polar-webhook.server';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
  const body = await request.text();
  const headers = {
    'webhook-id': request.headers.get('webhook-id') ?? '',
    'webhook-timestamp': request.headers.get('webhook-timestamp') ?? '',
    'webhook-signature': request.headers.get('webhook-signature') ?? ''
  };
  const payload = verifyPolarWebhook(body, headers, env.POLAR_WEBHOOK_SECRET!);

  if (!payload) {
    return new Response(JSON.stringify({ received: false }), { status: 403 });
  }

  await onPayload(payload);

  return new Response(JSON.stringify({ received: true }), { status: 200 });
};

function isSubscriptionPayload(payload: PolarWebhookPayload): payload is PolarSubscriptionWebhookPayload {
  return (
    payload.type === 'checkout.created' ||
    payload.type === 'checkout.updated' ||
    payload.type.startsWith('subscription.')
  );
}

function isOrderPayload(payload: PolarWebhookPayload): payload is PolarOrderWebhookPayload {
  return payload.type === 'order.paid' || payload.type === 'order.created' || payload.type === 'order.refunded';
}

function getEarlyAdopterEvent(type: string, data: SubscriptionData): TEarlyAdopterSubscriptionEvent['event'] | null {
  const isActive = data.status === 'active';

  switch (type) {
    case 'subscription.created':
      return isActive ? 'activated' : null;
    case 'subscription.updated':
      return isActive ? 'activated' : 'updated';
    case 'subscription.active':
    case 'subscription.uncanceled':
      return 'activated';
    case 'subscription.past_due':
    case 'subscription.canceled':
      return 'updated';
    case 'subscription.revoked':
      return 'revoked';
    default:
      return null;
  }
}

async function recordEarlyAdopterPurchase(type: string, data: SubscriptionData) {
  const event = getEarlyAdopterEvent(type, data);

  if (!event) {
    return;
  }

  const customerEmail = data.customer?.email;

  if (!customerEmail) {
    console.error('early adopter subscription event missing customer email', data.id);

    return;
  }

  const customerId = data.customer_id;
  const checkoutId = data.checkout_id;
  const result = await OrgPlanApiServer.recordEarlyAdopterEvent({
    event,
    subscriptionId: data.id,
    customerId,
    customerEmail,
    checkoutId,
    payload: data as unknown as Record<string, unknown>
  });

  if (!result) {
    throw new Error('Early adopter purchase request failed');
  }
}

function getOrgPlanData(data: SubscriptionData): TCreateOrgPlan | null {
  const metadata = data.metadata;
  const triggeredByRaw = readMetadataText(metadata?.triggeredBy);
  const triggeredBy = triggeredByRaw ? Number.parseInt(triggeredByRaw, 10) : Number.NaN;

  if (
    metadata?.kind === 'token_pack' ||
    !metadata?.orgId ||
    !triggeredByRaw ||
    !Number.isInteger(triggeredBy) ||
    triggeredBy <= 0
  ) {
    if (metadata?.kind !== 'token_pack') {
      console.error('subscription event missing org metadata');
    }

    return null;
  }

  const productId = data.product_id ?? data.product?.id;
  const productPlan = getPlanForPolarProductId(productId);

  if (!productPlan) {
    console.error('subscription event for unknown Polar product', { productId, subscriptionId: data.id });

    return null;
  }

  return {
    orgId: metadata.orgId,
    triggeredBy,
    planName: productPlan.plan,
    subscriptionId: data.id,
    payload: data as unknown as Record<string, unknown>
  };
}

async function syncOrgAddon(type: string, data: SubscriptionData) {
  const orgId = readMetadataText(data.metadata?.orgId);

  if (!orgId) {
    console.error('add-on subscription event missing org metadata', data.id);

    return;
  }

  const productId = data.product_id ?? data.product?.id;
  const result = await OrgAddonApiServer.sync({
    orgId,
    subscriptionId: data.id,
    productId,
    productMetadata: data.product?.metadata ?? {},
    seats: data.seats ?? null,
    status: type === 'subscription.revoked' ? 'revoked' : data.status,
    currentPeriodEnd: data.current_period_end ?? null,
    payload: data as unknown as Record<string, unknown>
  });

  if (!result) {
    throw new Error('Organization add-on sync request failed');
  }

  console.log('Add-on synced', { orgId, subscriptionId: data.id, ...result });
}

async function recordPastDue(subscriptionId: string, data: SubscriptionData) {
  const result = await OrgPlanApiServer.markOrgPlanPastDue({
    subscriptionId,
    payload: data as unknown as Record<string, unknown>
  });

  if (result.status === 'failed') {
    throw new Error('Failed payment request failed');
  }

  if (result.status === 'not_found') {
    console.log('Past-due subscription has no organization plan yet', subscriptionId);

    return;
  }

  console.log('Subscription past due recorded', summarizePlanForLog(result.plan));
}

async function recordSubscriptionState(subscriptionId: string, data: SubscriptionData) {
  const result = await OrgPlanApiServer.updateOrgPlan({
    subscriptionId,
    payload: data as unknown as Record<string, unknown>
  });

  if (!result) {
    throw new Error('Subscription state request failed');
  }

  console.log('Subscription state recorded', summarizePlanForLog(result));
}

function isFullyRefunded(order: PolarOrderWebhookData) {
  return order.status === 'refunded';
}

function readOrderSubscriptionId(order: PolarOrderWebhookData): string | null {
  const value = order.subscription_id;

  return typeof value === 'string' && value ? value : null;
}

function readOrderProductId(order: PolarOrderWebhookData): string | null {
  const value = order.product_id ?? order.product?.id;

  return typeof value === 'string' && value ? value : null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Adds a paid transcription pack's minutes. The API reads the minutes from the ordered product; only the org and the
 * buyer come from the checkout metadata, which our own checkout route filled from the session.
 */
async function recordTranscriptionPackOrder(order: PolarOrderWebhookData) {
  const orgId = readMetadataText(order.metadata?.orgId);
  const productId = readOrderProductId(order);

  if (!orgId || !productId) {
    console.error('transcription pack order missing org or product', order.id);

    return;
  }

  const triggeredByRaw = readMetadataText(order.metadata?.triggeredBy);
  const triggeredBy = triggeredByRaw && UUID_PATTERN.test(triggeredByRaw) ? triggeredByRaw : null;
  const amountCents = order.total_amount ?? 0;
  const result = await TranscriptionPurchaseApiServer.recordPurchase({
    orgId,
    triggeredBy,
    providerOrderId: order.id,
    productId,
    amountCents,
    currency: order.currency ?? 'USD',
    payload: order as unknown as Record<string, unknown>
  });

  if (!result) {
    throw new Error('Transcription purchase record request failed');
  }

  console.log('Transcription pack recorded', { orgId, orderId: order.id, ...result });
}

/**
 * A fully refunded first order of a plan or add-on subscription ends that subscription: the local row is deactivated
 * through the same path a revocation uses, and Polar is told to revoke, so the two systems cannot disagree. A refunded
 * renewal or proration order is a courtesy refund and leaves the subscription alone; its own canceled and revoked
 * events decide its fate. A repeat delivery finds nothing active and changes nothing.
 */
async function refundSubscriptionOrder(order: PolarOrderWebhookData) {
  const subscriptionId = readOrderSubscriptionId(order);
  const productId = readOrderProductId(order);
  const isAddon = isAddonProductId(productId);

  if (!subscriptionId || (!isAddon && !getPlanForPolarProductId(productId))) return;

  if (order.billing_reason !== 'subscription_create') {
    console.log('Refunded renewal or proration order left the subscription running', order.id);

    return;
  }

  if (isAddon) {
    await deactivateRefundedAddon(order, subscriptionId, productId!);
  } else {
    const cancelled = await OrgPlanApiServer.cancelOrgPlan({
      subscriptionId,
      payload: order as unknown as Record<string, unknown>
    });

    if (!cancelled) {
      throw new Error('Refunded plan cancellation request failed');
    }
  }

  await revokePolarSubscription(subscriptionId);
}

async function deactivateRefundedAddon(order: PolarOrderWebhookData, subscriptionId: string, productId: string) {
  const orgId = readMetadataText(order.metadata?.orgId);

  if (!orgId) {
    console.error('refunded add-on order missing org metadata', order.id);

    return;
  }

  const result = await OrgAddonApiServer.sync({
    orgId,
    subscriptionId,
    productId,
    productMetadata: order.product?.metadata ?? {},
    seats: null,
    status: 'revoked',
    currentPeriodEnd: null,
    payload: order as unknown as Record<string, unknown>
  });

  if (!result) {
    throw new Error('Refunded add-on deactivation request failed');
  }
}

async function revokePolarSubscription(subscriptionId: string) {
  if (!env.POLAR_ACCESS_TOKEN) {
    throw new Error('Refund revocation failed: POLAR_ACCESS_TOKEN is not configured');
  }

  const polar = new Polar({ accessToken: env.POLAR_ACCESS_TOKEN, server: dev ? 'sandbox' : 'production' });

  try {
    await polar.subscriptions.revoke({ id: subscriptionId });
  } catch (error) {
    const errorName = (error as { name?: string } | null)?.name ?? '';

    if (errorName === 'AlreadyCanceledSubscription' || errorName === 'ResourceNotFound') return;

    console.error('Failed to revoke the refunded Polar subscription', subscriptionId, error);

    throw error;
  }
}

async function onPayload(payload: PolarWebhookPayload) {
  console.log('Polar webhook', payload.type);

  if (isOrderPayload(payload)) {
    if (payload.type === 'order.refunded') {
      const refundedOrder = payload.data;

      if (getTranscriptionPackForProductId(readOrderProductId(refundedOrder))) {
        if (isFullyRefunded(refundedOrder)) {
          const refundResult = await TranscriptionPurchaseApiServer.refundPurchase({
            providerOrderId: refundedOrder.id
          });

          if (!refundResult) {
            throw new Error('Transcription purchase refund request failed');
          }
        }

        return;
      }

      if (refundedOrder.metadata?.kind === 'token_pack') {
        if (isFullyRefunded(refundedOrder)) {
          const refundResult = await CreditPurchaseApiServer.refundPurchase({ providerOrderId: refundedOrder.id });

          if (!refundResult) {
            throw new Error('Credit purchase refund request failed');
          }
        }

        return;
      }

      if (isFullyRefunded(refundedOrder)) {
        await refundSubscriptionOrder(refundedOrder);
      }

      return;
    }

    if (payload.type !== 'order.paid') {
      return;
    }

    const order = payload.data;
    const md = order.metadata ?? {};

    if (getTranscriptionPackForProductId(readOrderProductId(order))) {
      await recordTranscriptionPackOrder(order);

      return;
    }

    if (md.kind !== 'token_pack' || !md.orgId) {
      return;
    }

    const quantityFromItems = order.items?.[0]?.quantity;
    const quantityParsed = Number(md.quantity ?? '1');
    const quantity =
      quantityFromItems != null && quantityFromItems > 0
        ? quantityFromItems
        : Number.isFinite(quantityParsed) && quantityParsed > 0
          ? Math.trunc(quantityParsed)
          : 1;
    const tokensPerUnit = Number(md.tokensPerUnit ?? '') || TOKEN_PACK.TOKENS_PER_UNIT;
    const tokens = quantity * tokensPerUnit;
    const totalCents = order.total_amount ?? 0;
    const unitPriceCents = quantity > 0 ? Math.round(totalCents / quantity) : totalCents;

    const triggeredByRaw = readMetadataText(md.triggeredBy);
    let triggeredBy: string | undefined;

    if (
      triggeredByRaw &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(triggeredByRaw)
    ) {
      triggeredBy = triggeredByRaw;
    }

    const purchaseResult = await CreditPurchaseApiServer.recordPurchase({
      orgId: md.orgId,
      triggeredBy,
      providerOrderId: order.id,
      tokens,
      quantity,
      unitPriceCents,
      currency: order.currency ?? 'USD',
      payload: order as unknown as Record<string, unknown>
    });

    if (!purchaseResult) {
      throw new Error('Credit purchase record request failed');
    }

    return;
  }

  if (!isSubscriptionPayload(payload)) {
    console.log('Unknown Polar event', payload.type);

    return;
  }

  const data = payload.data as SubscriptionData;

  if (data.metadata?.kind === EARLY_ADOPTER_CLAIM_CHECKOUT_KIND) {
    if (payload.type.startsWith('subscription.')) {
      await recordEarlyAdopterPurchase(payload.type, data);
    }

    if (payload.type === 'subscription.past_due') {
      await recordPastDue(data.id, data);
    }

    return;
  }

  if (isAddonProductId(data.product_id ?? data.product?.id)) {
    if (payload.type.startsWith('subscription.')) {
      await syncOrgAddon(payload.type, data);
    }

    return;
  }

  const subscriptionId = data.id;
  const isSubscriptionActive = data.status === 'active';

  switch (payload.type) {
    case 'checkout.created':
      break;
    case 'checkout.updated':
      break;
    case 'subscription.created':
      if (isSubscriptionActive) {
        const planData = getOrgPlanData(data);

        if (!planData) {
          break;
        }

        const result = await OrgPlanApiServer.createOrgPlan(planData);

        if (!result) {
          throw new Error('Organization plan creation request failed');
        }

        console.log('Subscription created', summarizePlanForLog(result));
      }

      break;
    case 'subscription.updated':
      if (isSubscriptionActive) {
        const planData = getOrgPlanData(data);

        if (!planData) {
          break;
        }

        try {
          const result = await OrgPlanApiServer.activateOrgPlan(planData);

          if (!result) {
            throw new Error('Organization plan activation request failed');
          }

          console.log('Subscription activated', summarizePlanForLog(result));
        } catch (error) {
          console.error('Error activating org plan', error);
          throw error;
        }
      } else {
        await recordSubscriptionState(subscriptionId, data);
      }

      break;
    case 'subscription.active':
    case 'subscription.uncanceled': {
      const planData = getOrgPlanData(data);

      if (!planData) {
        break;
      }

      try {
        const result = await OrgPlanApiServer.activateOrgPlan(planData);

        if (!result) {
          throw new Error('Organization plan activation request failed');
        }

        console.log('Subscription activated', summarizePlanForLog(result));
      } catch (error) {
        console.error('Error activating org plan', error);
        throw error;
      }

      break;
    }
    case 'subscription.past_due':
      await recordPastDue(subscriptionId, data);

      break;
    case 'subscription.canceled':
      await recordSubscriptionState(subscriptionId, data);

      break;
    case 'subscription.revoked':
      {
        const result = await OrgPlanApiServer.cancelOrgPlan({
          subscriptionId,
          payload: data as unknown as Record<string, unknown>
        });

        if (!result) {
          throw new Error('Organization plan revocation request failed');
        }

        console.log('Subscription revoked', summarizePlanForLog(result));
      }

      break;
    default:
      // Exhaustive over `PolarSubscriptionWebhookPayload`; kept for future Polar event types.
      console.log('Unknown subscription-related event');

      break;
  }
}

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
  readAddonProductGrant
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

  const customerId = data.customerId ?? data.customer_id;
  const checkoutId = data.checkoutId ?? data.checkout_id;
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

  const productId = data.productId ?? data.product?.id;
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

  const productId = data.productId ?? data.product?.id;
  const result = await OrgAddonApiServer.sync({
    orgId,
    subscriptionId: data.id,
    productId,
    productMetadata: data.product?.metadata ?? {},
    seats: data.seats ?? null,
    status: type === 'subscription.revoked' ? 'revoked' : data.status,
    currentPeriodEnd: data.currentPeriodEnd ?? null,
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

function isFullyRefunded(order: PolarOrderWebhookData) {
  return order.status === 'refunded';
}

function readOrderSubscriptionId(order: PolarOrderWebhookData): string | null {
  const value = order.subscriptionId ?? order.subscription_id;

  return typeof value === 'string' && value ? value : null;
}

function readOrderProductId(order: PolarOrderWebhookData): string | null {
  const nestedProduct = order.product as { id?: string } | null | undefined;
  const value = order.productId ?? order.product_id ?? nestedProduct?.id;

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
  const amountCents = order.totalAmount ?? order.amount ?? 0;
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
 * A refunded plan order ends the subscription it paid for: the local plan is deactivated through the same path a
 * revocation uses, and Polar is told to revoke, so the two systems cannot disagree. Token packs are not touched here,
 * and a repeat delivery finds no active plan row and changes nothing.
 */
async function refundPlanOrder(order: PolarOrderWebhookData) {
  const subscriptionId = readOrderSubscriptionId(order);

  if (!subscriptionId) return;
  if (!getPlanForPolarProductId(readOrderProductId(order))) return;

  const cancelled = await OrgPlanApiServer.cancelOrgPlan({
    subscriptionId,
    payload: order as unknown as Record<string, unknown>
  });

  if (cancelled) {
    console.log('Refunded plan order cancelled the organization plan', subscriptionId);
  }

  await revokePolarSubscription(subscriptionId);
}

async function revokePolarSubscription(subscriptionId: string) {
  if (!env.POLAR_ACCESS_TOKEN) {
    console.error('Refund revocation skipped: POLAR_ACCESS_TOKEN is not configured', subscriptionId);

    return;
  }

  const polar = new Polar({ accessToken: env.POLAR_ACCESS_TOKEN, server: dev ? 'sandbox' : 'production' });

  try {
    await polar.subscriptions.revoke({ id: subscriptionId });
  } catch (error) {
    console.error('Failed to revoke the refunded Polar subscription', subscriptionId, error);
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
        await refundPlanOrder(refundedOrder);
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
    const totalCents = order.totalAmount ?? order.amount ?? 0;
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

  if (readAddonProductGrant(data.product?.metadata)) {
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

        try {
          const result = await OrgPlanApiServer.createOrgPlan(planData);
          console.log('Subscription created', summarizePlanForLog(result));
        } catch (error) {
          console.error('Error creating org plan', error);
        }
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
        try {
          const result = await OrgPlanApiServer.updateOrgPlan({
            subscriptionId,
            payload: data as unknown as Record<string, unknown>
          });
          console.log('Subscription state recorded', summarizePlanForLog(result));
        } catch (error) {
          console.error('Error recording subscription state', error);
        }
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
      try {
        const result = await OrgPlanApiServer.updateOrgPlan({
          subscriptionId,
          payload: data as unknown as Record<string, unknown>
        });
        console.log('Subscription state recorded', summarizePlanForLog(result));
      } catch (error) {
        console.error('Error recording subscription state', error);
      }

      break;
    case 'subscription.revoked':
      try {
        const result = await OrgPlanApiServer.cancelOrgPlan({
          subscriptionId,
          payload: data as unknown as Record<string, unknown>
        });
        console.log('Subscription revoked', summarizePlanForLog(result));
      } catch (error) {
        console.error('Error revoking org plan', error);
      }

      break;
    default:
      // Exhaustive over `PolarSubscriptionWebhookPayload`; kept for future Polar event types.
      console.log('Unknown subscription-related event');

      break;
  }
}

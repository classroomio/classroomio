import { Polar } from '@polar-sh/sdk';
import { getPlanForPolarProductId, isPurchasableProductId } from '@cio/utils/plans';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { getAccountOrganizations } from '$features/settings/api/billing.server';
import { isPlanDowngrade } from '$features/ui/utils/plan-downgrade-utils';
import { resolvePlanChangeAccess } from '$features/settings/utils/billing-portal-utils';
import type { RequestEvent } from './$types';

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

async function readPlanChangeRequest(request: Request) {
  try {
    const body = (await request.json()) as { orgId?: unknown; productId?: unknown; confirmDowngrade?: unknown };
    const orgId = typeof body.orgId === 'string' ? body.orgId : null;
    const productId = typeof body.productId === 'string' ? body.productId : null;

    const confirmDowngrade = body.confirmDowngrade === true;

    return { orgId, productId, confirmDowngrade };
  } catch {
    return { orgId: null, productId: null, confirmDowngrade: false };
  }
}

/**
 * Moves the org's existing Polar subscription to another plan instead of opening a second checkout, so the org is
 * never billed for two subscriptions. The plan row follows through the `subscription.updated` webhook.
 */
export const POST = async ({ request, locals, cookies }: RequestEvent) => {
  if (!locals.user) {
    return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
  }

  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return jsonResponse({ success: false, error: 'Expected a JSON body' }, 415);
  }

  const { orgId, productId, confirmDowngrade } = await readPlanChangeRequest(request);

  if (!isPurchasableProductId(productId)) {
    return jsonResponse({ success: false, error: 'Unknown product' }, 400);
  }

  const organizations = await getAccountOrganizations(cookies);
  if (!organizations) {
    return jsonResponse({ success: false, error: 'Could not load your account' }, 502);
  }

  const access = resolvePlanChangeAccess(organizations, orgId);

  if (access.status === 'forbidden') {
    return jsonResponse({ success: false, error: 'Only organization admins can change the plan' }, 403);
  }

  if (access.status === 'no-subscription') {
    return jsonResponse({ success: false, error: 'This organization has no subscription to change' }, 409);
  }

  const targetPlanName = getPlanForPolarProductId(productId)?.plan ?? '';

  if (!confirmDowngrade && isPlanDowngrade(access.planName, targetPlanName)) {
    return jsonResponse({ success: false, error: 'Confirm the downgrade to move to a lower plan' }, 409);
  }

  if (!env.POLAR_ACCESS_TOKEN) {
    return jsonResponse({ success: false, error: 'POLAR_ACCESS_TOKEN is not configured' }, 500);
  }

  const polar = new Polar({
    accessToken: env.POLAR_ACCESS_TOKEN,
    server: dev ? 'sandbox' : 'production'
  });

  try {
    const currentSubscription = await polar.subscriptions.get({ id: access.subscriptionId });

    if (currentSubscription.productId === productId) {
      return jsonResponse({ success: false, error: 'The organization is already on this plan' }, 409);
    }

    await polar.subscriptions.update({
      id: access.subscriptionId,
      subscriptionUpdate: { productId }
    });
  } catch (error) {
    console.error('change-plan error:', error);

    return jsonResponse({ success: false, error: 'Polar could not change the subscription' }, 502);
  }

  return jsonResponse({ success: true }, 200);
};

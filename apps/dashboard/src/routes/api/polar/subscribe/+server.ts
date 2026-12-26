import { Polar } from '@polar-sh/sdk';
import { getPlanForPolarProductId, isPurchasableProductId } from '@cio/utils/plans';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import type { RequestEvent } from './$types';
import { getAccountOrganizations } from '$features/settings/api/billing.server';
import { resolveSubscribeAccess } from '$features/settings/utils/billing-portal-utils';
import { getReturnPath } from '$lib/utils/functions/return-path';
import { UPGRADE_CONFIRMATION_PARAM, UPGRADE_PARAM, UPGRADE_PLAN_PARAM } from '$lib/utils/store/upgrade-modal';

export const GET = async ({ url, locals, cookies }: RequestEvent) => {
  const { user } = locals;

  if (!user) {
    return new Response('Unauthorized', { status: 401 });
  }

  const orgId = url.searchParams.get('orgId');

  if (!orgId) {
    return new Response('Missing orgId', { status: 400 });
  }

  const organizations = await getAccountOrganizations(cookies);

  if (!organizations) {
    return new Response('Failed to fetch account data', { status: 500 });
  }

  const access = resolveSubscribeAccess(organizations, orgId);

  if (access.status === 'forbidden') {
    return new Response('Only organization admins can manage billing', { status: 403 });
  }

  if (access.status === 'not-eligible') {
    return new Response('Plans are bought from the primary organization', { status: 409 });
  }

  if (access.status === 'has-subscription') {
    return new Response('This organization already has a subscription; change its plan instead', { status: 409 });
  }

  const productId = url.searchParams.get('products');

  if (!isPurchasableProductId(productId)) {
    return new Response('Unknown product', { status: 400 });
  }

  if (!env.POLAR_ACCESS_TOKEN) {
    return new Response('POLAR_ACCESS_TOKEN is not configured', { status: 500 });
  }

  const polar = new Polar({
    accessToken: env.POLAR_ACCESS_TOKEN,
    server: dev ? 'sandbox' : 'production'
  });

  const returnPath = getReturnPath(url.searchParams.get('returnTo'), `/org/${access.orgSlug}`);
  const successUrl = new URL(returnPath, url.origin);

  const purchasedPlan = getPlanForPolarProductId(productId)?.plan ?? '';

  successUrl.searchParams.set(UPGRADE_PARAM, 'true');
  successUrl.searchParams.set(UPGRADE_CONFIRMATION_PARAM, 'true');
  successUrl.searchParams.set(UPGRADE_PLAN_PARAM, purchasedPlan);

  const checkout = await polar.checkouts.create({
    products: [productId],
    customerEmail: user.email,
    successUrl: successUrl.toString(),
    metadata: {
      orgId: access.orgId,
      orgSlug: access.orgSlug,
      triggeredBy: String(access.memberId)
    }
  });

  return Response.redirect(checkout.url, 303);
};

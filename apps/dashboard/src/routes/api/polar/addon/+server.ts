import { Polar } from '@polar-sh/sdk';
import { EXTRA_ORGANIZATION_ADDON_PRODUCT_ID, EXTRA_STORAGE_ADDON_PRODUCT_ID } from '@cio/utils/plans';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { getAccountOrganizations } from '$features/settings/api/billing.server';
import {
  resolveAddonCheckoutAccess,
  resolveExtraStorageCheckoutAccess
} from '$features/settings/utils/billing-portal-utils';
import type { AddonCheckoutKey } from '$features/settings/utils/types';
import { getReturnPath } from '$lib/utils/functions/return-path';
import type { RequestEvent } from './$types';

const ADDON_CHECKOUTS: Record<
  AddonCheckoutKey,
  {
    getProductId: () => string;
    resolveAccess: typeof resolveAddonCheckoutAccess;
    unavailableError: string;
    notEligibleError: string;
  }
> = {
  'extra-organization': {
    getProductId: () => EXTRA_ORGANIZATION_ADDON_PRODUCT_ID,
    resolveAccess: resolveAddonCheckoutAccess,
    unavailableError: 'The extra organization add-on is not available yet',
    notEligibleError: 'This plan cannot add an extra organization'
  },
  'extra-storage': {
    getProductId: () => EXTRA_STORAGE_ADDON_PRODUCT_ID,
    resolveAccess: resolveExtraStorageCheckoutAccess,
    unavailableError: 'The extra storage add-on is not available yet',
    notEligibleError: 'Extra storage is sold on Starter, Growth and Scale, from the primary organization'
  }
};

function isAddonCheckoutKey(value: string | null): value is AddonCheckoutKey {
  return value !== null && Object.hasOwn(ADDON_CHECKOUTS, value);
}

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/**
 * Starts a Polar checkout for an add-on named by `?addon=` (`extra-organization` or `extra-storage`). Monthly only.
 * The checkout metadata names the org and member from the session, and the Polar webhook turns the resulting
 * subscription into an add-on grant.
 */
export const GET = async ({ url, locals, cookies }: RequestEvent) => {
  if (!locals.user) {
    return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
  }

  const addon = url.searchParams.get('addon');
  if (!isAddonCheckoutKey(addon)) {
    return jsonResponse({ success: false, error: 'Unknown add-on' }, 400);
  }

  const checkout = ADDON_CHECKOUTS[addon];
  const productId = checkout.getProductId();
  if (!productId) {
    return jsonResponse({ success: false, error: checkout.unavailableError }, 503);
  }

  const organizations = await getAccountOrganizations(cookies);
  if (!organizations) {
    return jsonResponse({ success: false, error: 'Could not load your account' }, 502);
  }

  const access = checkout.resolveAccess(organizations, url.searchParams.get('orgId'));

  if (access.status === 'forbidden') {
    return jsonResponse({ success: false, error: 'Only organization admins can buy add-ons' }, 403);
  }

  if (access.status === 'not-eligible') {
    return jsonResponse({ success: false, error: checkout.notEligibleError }, 409);
  }

  if (!env.POLAR_ACCESS_TOKEN) {
    return jsonResponse({ success: false, error: 'POLAR_ACCESS_TOKEN is not configured' }, 500);
  }

  const polar = new Polar({
    accessToken: env.POLAR_ACCESS_TOKEN,
    server: dev ? 'sandbox' : 'production'
  });

  const returnPath = getReturnPath(url.searchParams.get('returnTo'), `/org/${access.orgSlug}`);
  const successUrl = new URL(returnPath, url.origin);

  const polarCheckout = await polar.checkouts.create({
    products: [productId],
    customerEmail: locals.user.email,
    successUrl: successUrl.toString(),
    metadata: {
      orgId: access.orgId,
      orgSlug: access.orgSlug,
      triggeredBy: String(access.memberId),
      kind: 'addon'
    }
  });

  return Response.redirect(polarCheckout.url, 303);
};

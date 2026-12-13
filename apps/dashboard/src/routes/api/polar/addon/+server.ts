import { Polar } from '@polar-sh/sdk';
import { EXTRA_ORGANIZATION_ADDON_PRODUCT_ID } from '@cio/utils/plans';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { getAccountOrganizations } from '$features/settings/api/billing.server';
import { resolveAddonCheckoutAccess } from '$features/settings/utils/billing-portal-utils';
import { getReturnPath } from '$lib/utils/functions/return-path';
import type { RequestEvent } from './$types';

const EXTRA_ORGANIZATION_ADDON_KEY = 'extra-organization';

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/**
 * Starts a Polar checkout for the extra-organization add-on. Monthly only. The checkout metadata names the org and
 * member from the session, and the Polar webhook turns the resulting subscription into an add-on grant.
 */
export const GET = async ({ url, locals, cookies }: RequestEvent) => {
  if (!locals.user) {
    return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
  }

  if (url.searchParams.get('addon') !== EXTRA_ORGANIZATION_ADDON_KEY) {
    return jsonResponse({ success: false, error: 'Unknown add-on' }, 400);
  }

  if (!EXTRA_ORGANIZATION_ADDON_PRODUCT_ID) {
    return jsonResponse({ success: false, error: 'The extra organization add-on is not available yet' }, 503);
  }

  const organizations = await getAccountOrganizations(cookies);
  if (!organizations) {
    return jsonResponse({ success: false, error: 'Could not load your account' }, 502);
  }

  const access = resolveAddonCheckoutAccess(organizations, url.searchParams.get('orgId'));

  if (access.status === 'forbidden') {
    return jsonResponse({ success: false, error: 'Only organization admins can buy add-ons' }, 403);
  }

  if (access.status === 'not-eligible') {
    return jsonResponse({ success: false, error: 'This plan cannot add an extra organization' }, 409);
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

  const checkout = await polar.checkouts.create({
    products: [EXTRA_ORGANIZATION_ADDON_PRODUCT_ID],
    customerEmail: locals.user.email,
    successUrl: successUrl.toString(),
    metadata: {
      orgId: access.orgId,
      orgSlug: access.orgSlug,
      triggeredBy: String(access.memberId),
      kind: 'addon'
    }
  });

  return Response.redirect(checkout.url, 303);
};

import { Polar } from '@polar-sh/sdk';
import { TRANSCRIPTION_PACK_CHECKOUT_KIND, getTranscriptionPack } from '@cio/utils/plans';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { canBuyTranscriptionMinutes, getAccountOrganizations } from '$features/settings/api/billing.server';
import { resolveTranscriptionCheckoutAccess } from '$features/settings/utils/billing-portal-utils';
import { getReturnPath } from '$lib/utils/functions/return-path';
import type { RequestEvent } from './$types';

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/**
 * Starts a one-time Polar checkout for the transcription pack named by `?pack=`. The org and buyer come from the
 * session; the webhook later reads the minutes from the ordered product, never from this checkout's metadata.
 */
export const GET = async ({ url, locals, cookies }: RequestEvent) => {
  if (!locals.user) {
    return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
  }

  const pack = getTranscriptionPack(url.searchParams.get('pack'));
  if (!pack) {
    return jsonResponse({ success: false, error: 'Unknown transcription pack' }, 400);
  }

  const orgId = url.searchParams.get('orgId');
  if (!orgId) {
    return jsonResponse({ success: false, error: 'Missing orgId' }, 400);
  }

  const organizations = await getAccountOrganizations(cookies);
  if (!organizations) {
    return jsonResponse({ success: false, error: 'Could not load your account' }, 502);
  }

  if (resolveTranscriptionCheckoutAccess(organizations, orgId, true).status === 'forbidden') {
    return jsonResponse({ success: false, error: 'Only organization admins can buy transcription minutes' }, 403);
  }

  const canBuy = await canBuyTranscriptionMinutes(cookies, orgId);
  const access = resolveTranscriptionCheckoutAccess(organizations, orgId, canBuy);

  if (access.status === 'forbidden') {
    return jsonResponse({ success: false, error: 'Only organization admins can buy transcription minutes' }, 403);
  }

  if (access.status === 'not-eligible') {
    return jsonResponse({ success: false, error: 'Upgrade to a paid plan to buy transcription minutes' }, 409);
  }

  if (!env.POLAR_ACCESS_TOKEN) {
    return jsonResponse({ success: false, error: 'POLAR_ACCESS_TOKEN is not configured' }, 500);
  }

  const polar = new Polar({
    accessToken: env.POLAR_ACCESS_TOKEN,
    server: dev ? 'sandbox' : 'production'
  });

  const returnPath = getReturnPath(url.searchParams.get('returnTo'), `/org/${access.orgSlug}/settings/video`);
  const successUrl = new URL(returnPath, url.origin);
  successUrl.searchParams.set('minutes', 'success');

  const checkout = await polar.checkouts.create({
    products: [pack.productId],
    customerEmail: locals.user.email,
    successUrl: successUrl.toString(),
    metadata: {
      kind: TRANSCRIPTION_PACK_CHECKOUT_KIND,
      orgId: access.orgId,
      orgSlug: access.orgSlug,
      triggeredBy: locals.user.id
    }
  });

  return Response.redirect(checkout.url, 303);
};

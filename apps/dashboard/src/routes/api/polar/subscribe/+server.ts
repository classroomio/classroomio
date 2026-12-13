import { ROLE } from '@cio/utils/constants';
import { Polar } from '@polar-sh/sdk';
import { CLOUD_PLANS as PLANS } from '@cio/utils/plans';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import type { RequestEvent } from './$types';
import { classroomio, getApiHeaders } from '$lib/utils/services/api';

const SUBSCRIPTION_PRODUCT_IDS = new Set(
  Object.values(PLANS)
    .flatMap((plan) => {
      const cta = plan.CTA as { PRODUCT_ID?: string; PRODUCT_ID_YEARLY?: string };
      return [cta.PRODUCT_ID, cta.PRODUCT_ID_YEARLY];
    })
    .filter((id): id is string => Boolean(id))
);

/**
 * Sends the customer back to the page they upgraded from. Only in-app paths are accepted:
 * `//host` and `/\host` are protocol-relative URLs that would redirect off-site.
 */
function getReturnPath(returnTo: string | null, fallbackPath: string) {
  if (!returnTo || !returnTo.startsWith('/')) return fallbackPath;
  if (returnTo.startsWith('//') || returnTo.startsWith('/\\')) return fallbackPath;

  return returnTo;
}

export const GET = async ({ url, locals, cookies }: RequestEvent) => {
  const { user } = locals;

  if (!user) {
    return new Response('Unauthorized', { status: 401 });
  }

  const orgId = url.searchParams.get('orgId');

  if (!orgId) {
    return new Response('Missing orgId', { status: 400 });
  }

  const accountResponse = await classroomio.account.$get(undefined, getApiHeaders(cookies));

  if (!accountResponse.ok) {
    return new Response('Failed to fetch account data', { status: 500 });
  }

  const accountData = await accountResponse.json();

  if (!accountData.success) {
    return new Response('Failed to fetch account data', { status: 500 });
  }

  const org = accountData.organizations?.find((candidate) => candidate.id === orgId);

  if (!org?.siteName || !org.memberId) {
    return new Response('You are not a member of this organization', { status: 403 });
  }

  if (org.roleId !== ROLE.ADMIN) {
    return new Response('Only organization admins can manage billing', { status: 403 });
  }

  const productId = url.searchParams.get('products');

  if (!productId || !SUBSCRIPTION_PRODUCT_IDS.has(productId)) {
    return new Response('Unknown product', { status: 400 });
  }

  if (!env.POLAR_ACCESS_TOKEN) {
    return new Response('POLAR_ACCESS_TOKEN is not configured', { status: 500 });
  }

  const polar = new Polar({
    accessToken: env.POLAR_ACCESS_TOKEN,
    server: dev ? 'sandbox' : 'production'
  });

  const returnPath = getReturnPath(url.searchParams.get('returnTo'), `/org/${org.siteName}`);
  const successUrl = new URL(returnPath, url.origin);

  successUrl.searchParams.set('upgrade', 'true');
  successUrl.searchParams.set('confirmation', 'true');

  const checkout = await polar.checkouts.create({
    products: [productId],
    customerEmail: accountData.profile?.email ?? user.email,
    customerName: accountData.profile?.fullname || undefined,
    successUrl: successUrl.toString(),
    metadata: {
      orgId: org.id,
      orgSlug: org.siteName,
      triggeredBy: String(org.memberId)
    }
  });

  return Response.redirect(checkout.url, 303);
};

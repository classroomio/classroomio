import { dev } from '$app/environment';

const MARKETING_SITE_URL = dev ? 'http://localhost:5174' : 'https://classroomio.com';

/**
 * The account-free Early Adopter checkout has closed. Old links land on pricing with a notice instead of a checkout.
 */
export const GET = async () => {
  const pricingUrl = new URL('/pricing', MARKETING_SITE_URL);

  pricingUrl.searchParams.set('checkout', 'unavailable');

  return Response.redirect(pricingUrl.toString(), 303);
};

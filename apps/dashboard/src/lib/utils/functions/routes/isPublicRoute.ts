import { PUBLIC_API_ROUTES, PUBLIC_ROUTES } from '$lib/utils/constants/routes';

export const isPublicRoute = (route = '') => {
  return PUBLIC_ROUTES.some((publicRoute) => {
    const regex = new RegExp(publicRoute, 'g');
    return regex.test(route);
  });
};

/** Route ids served to anonymous readers whatever their path, like the help site at the address an academy picks. */
const PUBLIC_ROUTE_ID_PREFIXES = ['/(org-site)/[kbSitePath=kbSitePath]'];

export const isPublicRouteId = (routeId: string | null | undefined) => {
  if (!routeId) return false;

  return PUBLIC_ROUTE_ID_PREFIXES.some((prefix) => routeId === prefix || routeId.startsWith(`${prefix}/`));
};

export default isPublicRoute;

export const isPublicApiRoute = (pathname = '') => {
  return PUBLIC_API_ROUTES.some((route) => pathname.includes(route));
};

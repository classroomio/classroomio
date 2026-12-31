import {
  ZAPIER_PUBLIC_API_ROUTES,
  buildZapierRoutePath,
  type TZapierPublicApiRouteKey,
  type TZapierRouteParamNames,
  type TZapierRouteParams
} from '@cio/utils/constants/zapier';

import { apiUrl } from './config';

type TRouteParamsArgument<TKey extends TZapierPublicApiRouteKey> = [TZapierRouteParamNames<TKey>] extends [never]
  ? []
  : [params: TZapierRouteParams<TKey>];

/**
 * The `url` and `method` for a ClassroomIO public API route, to spread into `z.request`. The only way this app
 * builds a public API URL, so it can never call a route missing from `ZAPIER_PUBLIC_API_ROUTES`.
 */
export function apiRoute<TKey extends TZapierPublicApiRouteKey>(key: TKey, ...[params]: TRouteParamsArgument<TKey>) {
  const route = ZAPIER_PUBLIC_API_ROUTES[key];
  const path = buildZapierRoutePath(key, (params ?? {}) as TZapierRouteParams<TKey>);

  return { url: apiUrl(path), method: route.method };
}

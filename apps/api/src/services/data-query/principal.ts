import type { TOrganizationApiKey } from '@cio/db/types';
import { DATA_QUERY_SCOPES, type DataQueryScope } from '@cio/utils/constants/data-query';

import { AppError, ErrorCodes } from '@api/utils/errors';

/** Who a data query runs for: the organization, the admin it runs as, and the data scopes it holds. */
export type DataQueryPrincipal = {
  orgId: string;
  actorId: string | null;
  scopes: DataQueryScope[];
};

/**
 * The principal behind an API key or OAuth token: its creator or consenting user, with the data scopes the credential
 * holds. Zapier keys cannot query data, and `public_api:*` grants no data scope.
 */
export function getKeyDataQueryPrincipal(key: TOrganizationApiKey): DataQueryPrincipal {
  if (key.type === 'zapier') {
    throw new AppError('Zapier keys cannot query data', ErrorCodes.FORBIDDEN, 403);
  }

  const keyScopes: readonly string[] = key.scopes ?? [];
  const scopes = DATA_QUERY_SCOPES.filter((scope) => keyScopes.includes(scope));
  if (!scopes.includes('data:read')) {
    throw new AppError('This key is missing the data:read scope', ErrorCodes.FORBIDDEN, 403);
  }

  return { orgId: key.organizationId, actorId: key.createdByProfileId ?? null, scopes };
}

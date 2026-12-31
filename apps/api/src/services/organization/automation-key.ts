import type {
  TCreateOrganizationApiKey,
  TListOrganizationApiKeysQuery,
  TOrganizationApiKeyScope,
  TOrganizationApiKeyType
} from '@cio/utils/validation/organization';
import type { TOrganizationApiKey } from '@db/types';
import { createHash, randomBytes } from 'crypto';

import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  createOrganizationApiKey,
  getActiveOrganizationApiKeyByHash,
  getOrganizationApiKeyById,
  listOrganizationApiKeys,
  isUserOrgAdmin,
  rotateOrganizationApiKeyIfActive,
  updateOrganizationApiKey
} from '@cio/db/queries/organization';
import { AUTOMATION_TYPE } from '@cio/utils/plans';
import { assertOrganizationAutomationKeyCreationAllowed, assertPublicApiAllowed } from './automation-usage';

/**
 * Scopes a newly created key receives. Exported so the scope-backfill migrations
 * can be checked against it: each one widens existing keys only when their scope
 * list matches the default as it stood before that scope was added, so the two
 * drifting apart silently leaves existing keys short.
 */
export const DEFAULT_SCOPES: Record<TOrganizationApiKeyType, TOrganizationApiKeyScope[]> = {
  mcp: [
    'course:read',
    'course:write',
    'course:tag:write',
    'course:exercise:read',
    'course:exercise:write',
    'cohort:read',
    'cohort:write',
    'course:member:read',
    'course:member:write',
    'course:certificate:read',
    'course:certificate:write',
    'analytics:read',
    'media:write',
    'course:submission:read',
    'course:submission:write',
    'course:student:write',
    'audience:read',
    'audience:write',
    'team:read',
    'team:write',
    'organization:read',
    'organization:write',
    'organization:domain:write',
    'learning_path:read',
    'learning_path:write',
    'migration:read',
    'migration:write'
  ],
  api: ['public_api:*'],
  zapier: ['public_api:*']
};

function getDefaultLabel(type: TOrganizationApiKeyType) {
  switch (type) {
    case 'mcp':
      return 'MCP key';
    case 'api':
      return 'API key';
    case 'zapier':
      return 'Zapier key';
  }
}

function generateOrganizationApiKeySecret(type: TOrganizationApiKeyType) {
  return `cio_${type}_${randomBytes(24).toString('base64url')}`;
}

function hashSecret(secret: string) {
  return createHash('sha256').update(secret).digest('hex');
}

function getSecretPrefix(secret: string) {
  return secret.slice(0, 16);
}

function isExpired(expiresAt: string | null) {
  return Boolean(expiresAt && new Date(expiresAt).getTime() <= Date.now());
}

export type OrganizationApiKeySummary = Omit<TOrganizationApiKey, 'secretHash'>;

function sanitizeOrganizationApiKey(key: TOrganizationApiKey): OrganizationApiKeySummary {
  const { secretHash: _secretHash, ...rest } = key;
  return rest;
}

export function organizationApiKeyHasScopes(
  keyScopes: string[],
  requiredScopes: readonly TOrganizationApiKeyScope[]
): boolean {
  if (requiredScopes.length === 0) {
    return true;
  }

  const scopeSet = new Set(keyScopes);
  return requiredScopes.every((scope) => scopeSet.has(scope));
}

/**
 * The 403 message for a key that lacks scopes. It names the missing scopes and, when
 * some key type includes all of them by default, which type that is, so the caller
 * can tell a wrong key type from a wrong course.
 */
export function describeMissingScopes(
  keyScopes: string[],
  requiredScopes: readonly TOrganizationApiKeyScope[]
): string {
  const scopeSet = new Set(keyScopes);
  const missing = requiredScopes.filter((scope) => !scopeSet.has(scope));
  const message = 'Automation key is missing required scopes';

  if (missing.length === 0) {
    return message;
  }

  const keyTypes = (Object.keys(DEFAULT_SCOPES) as TOrganizationApiKeyType[]).filter((type) =>
    missing.every((scope) => DEFAULT_SCOPES[type].includes(scope))
  );
  const hint = keyTypes.length > 0 ? ` (included by default in ${keyTypes.join(' and ')} keys)` : '';

  return `${message}: ${missing.join(', ')}${hint}`;
}

export async function listOrganizationApiKeysService(
  organizationId: string,
  query: TListOrganizationApiKeysQuery
): Promise<OrganizationApiKeySummary[]> {
  const keys = await listOrganizationApiKeys(organizationId, query.type);
  return keys.map(sanitizeOrganizationApiKey);
}

export async function createOrganizationApiKeyService(
  organizationId: string,
  createdByProfileId: string,
  payload: TCreateOrganizationApiKey
): Promise<{ key: OrganizationApiKeySummary; secret: string }> {
  await assertOrganizationAutomationKeyCreationAllowed(organizationId, payload.type);

  const secret = generateOrganizationApiKeySecret(payload.type);
  const key = await createOrganizationApiKey({
    organizationId,
    createdByProfileId,
    type: payload.type,
    label: payload.label?.trim() || getDefaultLabel(payload.type),
    secretPrefix: getSecretPrefix(secret),
    secretHash: hashSecret(secret),
    scopes: payload.scopes ?? DEFAULT_SCOPES[payload.type],
    expiresAt: payload.expiresAt ?? null
  });

  return {
    key: sanitizeOrganizationApiKey(key),
    secret
  };
}

export async function revokeOrganizationApiKeyService(organizationId: string, keyId: string) {
  const existing = await getOrganizationApiKeyById(organizationId, keyId);
  if (!existing) {
    throw new AppError('Organization API key not found', ErrorCodes.ORGANIZATION_API_KEY_NOT_FOUND, 404);
  }

  const updated = await updateOrganizationApiKey(organizationId, keyId, {
    revokedAt: new Date().toISOString()
  });

  if (!updated) {
    throw new AppError('Failed to revoke organization API key', ErrorCodes.ORGANIZATION_API_KEY_REVOKE_FAILED, 500);
  }

  return sanitizeOrganizationApiKey(updated);
}

export async function rotateOrganizationApiKeyService(organizationId: string, keyId: string) {
  const existing = await getOrganizationApiKeyById(organizationId, keyId);
  if (!existing) {
    throw new AppError('Organization API key not found', ErrorCodes.ORGANIZATION_API_KEY_NOT_FOUND, 404);
  }

  if (existing.revokedAt) {
    throw new AppError(
      'Cannot rotate a revoked organization API key',
      ErrorCodes.ORGANIZATION_API_KEY_ROTATE_FAILED,
      400
    );
  }

  const secret = generateOrganizationApiKeySecret(existing.type);
  const updated = await rotateOrganizationApiKeyIfActive(organizationId, keyId, {
    secretPrefix: getSecretPrefix(secret),
    secretHash: hashSecret(secret)
  });

  if (!updated) {
    throw new AppError(
      'Organization API key was revoked before rotation completed',
      ErrorCodes.ORGANIZATION_API_KEY_ROTATE_FAILED,
      409
    );
  }

  return {
    key: sanitizeOrganizationApiKey(updated),
    secret
  };
}

/**
 * Resolves a raw key secret to its active key. Throws 401 when the key is unknown or expired, and 403 when an API key
 * belongs to an organization whose current plan no longer includes the public API (for example after a downgrade).
 */
export async function authenticateOrganizationApiKeyService(rawSecret: string): Promise<TOrganizationApiKey> {
  const key = await getActiveOrganizationApiKeyByHash(hashSecret(rawSecret));

  if (!key) {
    throw new AppError('Invalid organization API key', ErrorCodes.UNAUTHORIZED, 401);
  }

  if (isExpired(key.expiresAt ?? null)) {
    throw new AppError('Organization API key has expired', ErrorCodes.UNAUTHORIZED, 401);
  }

  const creatorIsAdmin = await isUserOrgAdmin(key.organizationId, key.createdByProfileId);
  if (!creatorIsAdmin) {
    throw new AppError('Organization API key owner is no longer an admin', ErrorCodes.UNAUTHORIZED, 401);
  }

  if (key.type === AUTOMATION_TYPE.API) {
    await assertPublicApiAllowed(key.organizationId);
  }

  return key;
}

export async function touchOrganizationApiKeyLastUsedService(key: TOrganizationApiKey): Promise<void> {
  await updateOrganizationApiKey(key.organizationId, key.id, {
    lastUsedAt: new Date().toISOString()
  });
}

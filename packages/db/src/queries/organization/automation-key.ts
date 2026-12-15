import * as schema from '@db/schema';

import { and, count, desc, eq, isNull } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import type { TNewOrganizationApiKey, TOrganizationApiKey, TOrganizationApiKeyType } from '@db/types';

export const createOrganizationApiKey = async (data: TNewOrganizationApiKey): Promise<TOrganizationApiKey> => {
  try {
    const [row] = await db.insert(schema.organizationApiKey).values(data).returning();

    if (!row) {
      throw new Error('Failed to create organization API key');
    }

    return row;
  } catch (error) {
    console.error('createOrganizationApiKey error:', error);
    throw new Error('Failed to create organization API key');
  }
};

export const listOrganizationApiKeys = async (
  organizationId: string,
  type?: TOrganizationApiKeyType
): Promise<TOrganizationApiKey[]> => {
  try {
    const conditions = [
      eq(schema.organizationApiKey.organizationId, organizationId),
      isNull(schema.organizationApiKey.oauthConsentId)
    ];

    if (type) {
      conditions.push(eq(schema.organizationApiKey.type, type));
    }

    return db
      .select()
      .from(schema.organizationApiKey)
      .where(and(...conditions))
      .orderBy(desc(schema.organizationApiKey.createdAt));
  } catch (error) {
    console.error('listOrganizationApiKeys error:', error);
    throw new Error('Failed to list organization API keys');
  }
};

export const countActiveOrganizationApiKeys = async (
  organizationId: string,
  type: TOrganizationApiKeyType
): Promise<number> => {
  try {
    const [row] = await db
      .select({ total: count() })
      .from(schema.organizationApiKey)
      .where(
        and(
          eq(schema.organizationApiKey.organizationId, organizationId),
          eq(schema.organizationApiKey.type, type),
          isNull(schema.organizationApiKey.revokedAt),
          isNull(schema.organizationApiKey.oauthConsentId)
        )
      );

    return Number(row?.total ?? 0);
  } catch (error) {
    console.error('countActiveOrganizationApiKeys error:', error);
    throw new Error('Failed to count active organization API keys');
  }
};

export const getOrganizationApiKeyById = async (
  organizationId: string,
  keyId: string
): Promise<TOrganizationApiKey | null> => {
  try {
    const [row] = await db
      .select()
      .from(schema.organizationApiKey)
      .where(
        and(
          eq(schema.organizationApiKey.organizationId, organizationId),
          eq(schema.organizationApiKey.id, keyId),
          isNull(schema.organizationApiKey.oauthConsentId)
        )
      )
      .limit(1);

    return row || null;
  } catch (error) {
    console.error('getOrganizationApiKeyById error:', error);
    throw new Error('Failed to get organization API key by id');
  }
};

export const getActiveOrganizationApiKeyByHash = async (secretHash: string): Promise<TOrganizationApiKey | null> => {
  try {
    const [row] = await db
      .select()
      .from(schema.organizationApiKey)
      .where(and(eq(schema.organizationApiKey.secretHash, secretHash), isNull(schema.organizationApiKey.revokedAt)))
      .limit(1);

    return row || null;
  } catch (error) {
    console.error('getActiveOrganizationApiKeyByHash error:', error);
    throw new Error('Failed to get organization API key by hash');
  }
};

/** A key or OAuth connection of the organization that has not been revoked. Expiry is the caller's to check. */
export const getUnrevokedOrganizationApiKeyById = async (
  organizationId: string,
  keyId: string
): Promise<TOrganizationApiKey | null> => {
  try {
    const [row] = await db
      .select()
      .from(schema.organizationApiKey)
      .where(
        and(
          eq(schema.organizationApiKey.organizationId, organizationId),
          eq(schema.organizationApiKey.id, keyId),
          isNull(schema.organizationApiKey.revokedAt)
        )
      )
      .limit(1);

    return row || null;
  } catch (error) {
    console.error('getUnrevokedOrganizationApiKeyById error:', error);
    throw new Error('Failed to get organization API key by id');
  }
};

export const updateOrganizationApiKey = async (
  organizationId: string,
  keyId: string,
  data: Partial<TOrganizationApiKey>
): Promise<TOrganizationApiKey | null> => {
  try {
    const [row] = await db
      .update(schema.organizationApiKey)
      .set({
        ...data,
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.organizationApiKey.organizationId, organizationId), eq(schema.organizationApiKey.id, keyId)))
      .returning();

    return row || null;
  } catch (error) {
    console.error('updateOrganizationApiKey error:', error);
    throw new Error('Failed to update organization API key');
  }
};

export const rotateOrganizationApiKeyIfActive = async (
  organizationId: string,
  keyId: string,
  data: Pick<TOrganizationApiKey, 'secretPrefix' | 'secretHash'>
): Promise<TOrganizationApiKey | null> => {
  try {
    const [row] = await db
      .update(schema.organizationApiKey)
      .set({
        secretPrefix: data.secretPrefix,
        secretHash: data.secretHash,
        lastUsedAt: null,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(schema.organizationApiKey.organizationId, organizationId),
          eq(schema.organizationApiKey.id, keyId),
          isNull(schema.organizationApiKey.revokedAt)
        )
      )
      .returning();

    return row || null;
  } catch (error) {
    console.error('rotateOrganizationApiKeyIfActive error:', error);
    throw new Error('Failed to rotate organization API key');
  }
};

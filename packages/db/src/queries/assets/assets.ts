import * as schema from '@db/schema';

import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  gt,
  gte,
  like,
  lt,
  ne,
  or,
  sql,
  type SQL,
  type InferSelectModel
} from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TAsset, TAssetUsage, TNewAsset, TNewAssetUsage } from '@db/types';
import { isValidUuid } from '@cio/utils/validation';

export interface ListAssetsOptions {
  page?: number;
  limit?: number;
  kind?: string;
  status?: string;
  search?: string;
  includeExternal?: boolean;
}

export interface ListAssetsResult {
  items: TAsset[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AssetStorageSummary {
  totalBytes: number;
  internalBytes: number;
  externalAssetCount: number;
  bytesByKind: Record<string, number>;
}

export class AssetUsageAlreadyExistsError extends Error {
  constructor() {
    super('Asset is already attached to this target');
    this.name = 'AssetUsageAlreadyExistsError';
  }
}

export interface AssetDetachInput {
  usageId?: string;
  targetType?: string;
  targetId?: string;
  slotType?: string;
  slotKey?: string | null;
  position?: number | null;
}

function buildAssetWhereConditions(orgId: string, options: ListAssetsOptions): SQL[] {
  const conditions: SQL[] = [eq(schema.asset.organizationId, orgId)];

  if (options.kind) {
    conditions.push(eq(schema.asset.kind, options.kind));
  }

  if (options.status) {
    conditions.push(eq(schema.asset.status, options.status));
  }

  if (options.includeExternal === false) {
    conditions.push(eq(schema.asset.isExternal, false));
  }

  if (options.search?.trim()) {
    const search = `%${options.search.trim().toLowerCase()}%`;
    conditions.push(
      sql`(
        lower(coalesce(${schema.asset.title}, '')) like ${search}
        or lower(coalesce(${schema.asset.description}, '')) like ${search}
        or lower(coalesce(${schema.asset.storageKey}, '')) like ${search}
      )`
    );
  }

  return conditions;
}

export async function createAsset(values: TNewAsset, dbClient: DbOrTxClient = db): Promise<TAsset> {
  try {
    const [created] = await dbClient.insert(schema.asset).values(values).returning();
    if (!created) {
      throw new Error('Failed to create asset');
    }

    return created;
  } catch (error) {
    console.error('createAsset error:', error);
    throw new Error(`Failed to create asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Bytes an uploaded asset already holds under this storage key, 0 when none is stored or it no longer counts. */
export async function getMeteredBytesByStorageKey(
  orgId: string,
  provider: string,
  storageKey: string,
  dbClient: DbOrTxClient = db
): Promise<number> {
  const [row] = await dbClient
    .select({ byteSize: schema.asset.byteSize })
    .from(schema.asset)
    .where(
      and(
        eq(schema.asset.organizationId, orgId),
        eq(schema.asset.provider, provider),
        eq(schema.asset.storageKey, storageKey),
        eq(schema.asset.isExternal, false),
        ne(schema.asset.status, 'archived')
      )
    )
    .limit(1);

  return Number(row?.byteSize ?? 0);
}

/**
 * Inserts the asset, or returns the row already holding its storage key.
 * With `updateOnConflict: false` an existing row is returned untouched, whatever its kind.
 */
export async function createOrGetAssetByStorageKey(
  values: TNewAsset,
  dbClient: DbOrTxClient = db,
  options: { updateOnConflict?: boolean } = {}
): Promise<TAsset> {
  try {
    if (!values.storageKey) {
      return createAsset(values, dbClient);
    }

    if (options.updateOnConflict === false) {
      const [inserted] = await dbClient
        .insert(schema.asset)
        .values(values)
        .onConflictDoNothing({
          target: [schema.asset.organizationId, schema.asset.provider, schema.asset.storageKey]
        })
        .returning();
      if (inserted) return inserted;

      const [existing] = await dbClient
        .select()
        .from(schema.asset)
        .where(
          and(
            eq(schema.asset.organizationId, values.organizationId),
            eq(schema.asset.provider, values.provider ?? 'upload'),
            eq(schema.asset.storageKey, values.storageKey)
          )
        )
        .limit(1);
      if (!existing) throw new Error('Failed to create or get asset');

      return existing;
    }

    const [createdOrUpdated] = await dbClient
      .insert(schema.asset)
      .values(values)
      .onConflictDoUpdate({
        target: [schema.asset.organizationId, schema.asset.provider, schema.asset.storageKey],
        set: {
          sourceUrl: values.sourceUrl,
          mimeType: values.mimeType,
          byteSize: values.byteSize,
          checksum: values.checksum,
          title: values.title,
          description: values.description,
          thumbnailUrl: values.thumbnailUrl,
          durationSeconds: values.durationSeconds,
          aspectRatio: values.aspectRatio,
          metadata: values.metadata,
          updatedAt: new Date().toISOString()
        }
      })
      .returning();

    if (!createdOrUpdated) {
      throw new Error('Failed to create or get asset');
    }

    return createdOrUpdated;
  } catch (error) {
    console.error('createOrGetAssetByStorageKey error:', error);
    throw new Error(`Failed to create or get asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getAssetById(
  assetId: string,
  orgId?: string,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const conditions = [eq(schema.asset.id, assetId)];
    if (orgId) {
      conditions.push(eq(schema.asset.organizationId, orgId));
    }

    const [item] = await dbClient
      .select()
      .from(schema.asset)
      .where(and(...conditions))
      .limit(1);

    return item || null;
  } catch (error) {
    console.error('getAssetById error:', error);
    throw new Error(`Failed to get asset by id: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getActiveAssetBySourceUrl(
  orgId: string,
  provider: string,
  sourceUrl: string,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [item] = await dbClient
      .select()
      .from(schema.asset)
      .where(
        and(
          eq(schema.asset.organizationId, orgId),
          eq(schema.asset.provider, provider),
          eq(schema.asset.sourceUrl, sourceUrl),
          eq(schema.asset.status, 'active')
        )
      )
      .orderBy(asc(schema.asset.createdAt))
      .limit(1);

    return item || null;
  } catch (error) {
    console.error('getActiveAssetBySourceUrl error:', error);
    throw new Error(`Failed to get asset by source url: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getAssetsByIds(
  assetIds: string[],
  orgId?: string,
  dbClient: DbOrTxClient = db
): Promise<TAsset[]> {
  try {
    if (assetIds.length === 0) {
      return [];
    }

    const conditions: SQL[] = [inArray(schema.asset.id, assetIds)];
    if (orgId) {
      conditions.push(eq(schema.asset.organizationId, orgId));
    }

    return await dbClient
      .select()
      .from(schema.asset)
      .where(and(...conditions));
  } catch (error) {
    console.error('getAssetsByIds error:', error);
    throw new Error(`Failed to get assets by ids: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Storage keys and prefixes that another asset row still points at. */
export async function assetLocationsReferencedElsewhere(
  assetId: string,
  keys: string[],
  prefixes: string[],
  dbClient: DbOrTxClient = db
) {
  const sharedKeys = new Set<string>();
  const sharedPrefixes = new Set<string>();
  if (keys.length === 0 && prefixes.length === 0) {
    return { keys: sharedKeys, prefixes: sharedPrefixes };
  }

  try {
    const conditions: SQL[] = [];
    if (keys.length > 0) {
      conditions.push(
        inArray(schema.asset.storageKey, keys),
        inArray(schema.asset.hlsManifestKey, keys),
        inArray(schema.asset.hlsAudioKey, keys)
      );
    }

    for (const prefix of prefixes) {
      const pattern = `${prefix}%`;
      const contained = `%${prefix.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
      conditions.push(
        like(schema.asset.storageKey, pattern),
        like(schema.asset.hlsManifestKey, pattern),
        like(schema.asset.hlsAudioKey, pattern),
        sql`${schema.asset.thumbnailUrl} like ${contained}`,
        sql`${schema.asset.thumbnailCandidates}::text like ${contained}`,
        sql`${schema.asset.sourceUrl} like ${contained}`,
        sql`${schema.asset.metadata}::text like ${contained}`
      );
    }

    const rows = await dbClient
      .select({
        storageKey: schema.asset.storageKey,
        hlsManifestKey: schema.asset.hlsManifestKey,
        hlsAudioKey: schema.asset.hlsAudioKey,
        thumbnailUrl: schema.asset.thumbnailUrl,
        thumbnailCandidates: schema.asset.thumbnailCandidates,
        sourceUrl: schema.asset.sourceUrl,
        metadata: schema.asset.metadata
      })
      .from(schema.asset)
      .where(and(ne(schema.asset.id, assetId), or(...conditions)));

    for (const row of rows) {
      const metadataText = row.metadata == null ? null : JSON.stringify(row.metadata);
      const locations = [
        row.storageKey,
        row.hlsManifestKey,
        row.hlsAudioKey,
        row.thumbnailUrl,
        row.sourceUrl,
        metadataText,
        ...row.thumbnailCandidates
      ].filter((location): location is string => Boolean(location));
      for (const location of locations) {
        if (keys.includes(location)) sharedKeys.add(location);
        for (const prefix of prefixes) {
          if (location.startsWith(prefix) || location.includes(prefix)) sharedPrefixes.add(prefix);
        }
      }
    }

    return { keys: sharedKeys, prefixes: sharedPrefixes };
  } catch (error) {
    console.error('assetLocationsReferencedElsewhere error:', error);
    throw new Error(
      `Failed to check shared asset locations: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function listAssetsByOrg(orgId: string, options: ListAssetsOptions = {}): Promise<ListAssetsResult> {
  try {
    const page = options.page && options.page > 0 ? options.page : 1;
    const limit = options.limit && options.limit > 0 ? Math.min(options.limit, 100) : 20;
    const offset = (page - 1) * limit;

    const conditions = buildAssetWhereConditions(orgId, options);

    const [totalRow] = await db
      .select({ count: count(schema.asset.id) })
      .from(schema.asset)
      .where(and(...conditions));

    const total = Number(totalRow?.count ?? 0);

    const items = await db
      .select()
      .from(schema.asset)
      .where(and(...conditions))
      .orderBy(desc(schema.asset.createdAt), desc(schema.asset.id))
      .limit(limit)
      .offset(offset);

    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    };
  } catch (error) {
    console.error('listAssetsByOrg error:', error);
    throw new Error(
      `Failed to list assets by organization: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function countAssetsByOrg(orgId: string, options: ListAssetsOptions = {}): Promise<number> {
  try {
    const conditions = buildAssetWhereConditions(orgId, options);
    const [totalRow] = await db
      .select({ count: count(schema.asset.id) })
      .from(schema.asset)
      .where(and(...conditions));

    return Number(totalRow?.count ?? 0);
  } catch (error) {
    console.error('countAssetsByOrg error:', error);
    throw new Error(
      `Failed to count assets by organization: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function updateAsset(
  assetId: string,
  orgId: string,
  data: Partial<TAsset>,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [updated] = await dbClient
      .update(schema.asset)
      .set({ ...data, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('updateAsset error:', error);
    throw new Error(`Failed to update asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface InitHlsAssetInput {
  organizationId: string;
  createdByProfileId: string;
  title: string | null;
  byteSize: number | null;
  mimeType: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Insert an asset row in `processing` status for an HLS upload. The
 * storage layout (storageKey / hlsManifestKey / hlsAudioKey) is filled in
 * by finalizeHlsAsset once the browser encoder has written everything to
 * R2 — we just need an id to namespace the segments under.
 */
export async function createHlsAssetPlaceholder(
  input: InitHlsAssetInput,
  dbClient: DbOrTxClient = db
): Promise<TAsset> {
  try {
    const [created] = await dbClient
      .insert(schema.asset)
      .values({
        organizationId: input.organizationId,
        kind: 'video',
        provider: 'upload',
        storageProvider: 's3',
        title: input.title,
        byteSize: input.byteSize,
        mimeType: input.mimeType,
        isExternal: false,
        status: 'processing',
        createdByProfileId: input.createdByProfileId,
        ...(input.metadata ? { metadata: input.metadata } : {})
      })
      .returning();

    if (!created) {
      throw new Error('Failed to create HLS asset placeholder');
    }

    return created;
  } catch (error) {
    console.error('createHlsAssetPlaceholder error:', error);
    throw new Error(
      `Failed to create HLS asset placeholder: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface FinalizeHlsAssetInput {
  manifestKey: string;
  audioKey: string | null;
  durationSeconds: number | null;
  aspectRatio: string | null;
  byteSize: number;
  thumbnailUrl: string | null;
  thumbnailCandidates: string[];
  metadata: Record<string, unknown>;
}

export async function finalizeHlsAsset(
  assetId: string,
  orgId: string,
  input: FinalizeHlsAssetInput,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [updated] = await dbClient
      .update(schema.asset)
      .set({
        hlsManifestKey: input.manifestKey,
        hlsAudioKey: input.audioKey,
        // storageKey stays null for HLS assets so lesson-media.ts (which
        // signs storageKey as the canonical video URL) doesn't overwrite
        // the HLS manifest URL. The transcription enqueue path reads
        // hlsAudioKey for HLS assets — see startTranscriptionOnlyMediaJob.
        durationSeconds: input.durationSeconds,
        aspectRatio: input.aspectRatio,
        byteSize: input.byteSize,
        thumbnailUrl: input.thumbnailUrl,
        thumbnailCandidates: input.thumbnailCandidates,
        metadata: input.metadata,
        status: 'active',
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('finalizeHlsAsset error:', error);
    throw new Error(`Failed to finalize HLS asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Patch keys into `assets.metadata` without disturbing the rest of the column.
 * Callers that need to add a key must use this rather than passing `metadata`
 * to `updateAsset`, which performs a plain `.set()` and replaces the column.
 */
export async function mergeAssetMetadata(
  assetId: string,
  orgId: string,
  patch: Record<string, unknown>,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.asset)
      .set({
        metadata: sql`coalesce(${schema.asset.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`,
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)));
  } catch (error) {
    console.error('mergeAssetMetadata error:', error);
    throw new Error(`Failed to merge asset metadata: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Maps each asset id that exists to the organization that owns it. Ids with no asset row are absent.
 */
export async function getAssetOrganizationIdsByAssetIds(
  assetIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, string>> {
  try {
    if (assetIds.length === 0) {
      return new Map();
    }

    const rows = await dbClient
      .select({ id: schema.asset.id, organizationId: schema.asset.organizationId })
      .from(schema.asset)
      .where(inArray(schema.asset.id, assetIds));

    return new Map(rows.map((row) => [row.id, row.organizationId]));
  } catch (error) {
    console.error('getAssetOrganizationIdsByAssetIds error:', error);
    throw new Error(
      `Failed to get asset organizations by asset ids: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Looks up which organizations own the given storage keys. Used to authorize
 * download presigns for keys minted before organization-prefixed keys existed,
 * where ownership cannot be read off the key itself.
 *
 * Asset uniqueness is scoped per organization, so the same unprefixed key can
 * be registered by more than one. Every owner is returned rather than one, so
 * the caller can refuse a key whose ownership is ambiguous instead of matching
 * whichever row happened to be kept.
 */
export async function getAssetOrganizationIdsByStorageKeys(
  storageKeys: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, string[]>> {
  try {
    if (storageKeys.length === 0) {
      return new Map();
    }

    const rows = await dbClient
      .select({ storageKey: schema.asset.storageKey, organizationId: schema.asset.organizationId })
      .from(schema.asset)
      .where(inArray(schema.asset.storageKey, storageKeys));

    const ownersByKey = new Map<string, string[]>();
    for (const row of rows) {
      if (!row.storageKey) continue;

      ownersByKey.set(row.storageKey, [...(ownersByKey.get(row.storageKey) ?? []), row.organizationId]);
    }

    return ownersByKey;
  } catch (error) {
    console.error('getAssetOrganizationIdsByStorageKeys error:', error);
    throw new Error(
      `Failed to get asset organizations by storage keys: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export type AssetHlsStatus = 'none' | 'pending' | 'converting' | 'ready' | 'failed' | 'skipped';

/**
 * The asset status once its encode will produce nothing. A genuine `failed` encode makes an uploaded
 * video still `processing` become `failed`, so the failure is visible instead of reading as in-progress
 * forever. A deliberate `skipped` encode makes it `active` instead, since nothing was wrong and its
 * original file plays — including clearing a stale `failed` left by an earlier attempt, so a replayed
 * skip doesn't leave an obsolete Failed badge. Either way this is what lets it be archived and show up
 * in the media list instead of looking stuck; `archived` itself is never touched.
 */
function statusAfterUnfinishedEncode(hlsStatus: 'failed' | 'skipped') {
  if (hlsStatus === 'failed') {
    return sql`case when ${schema.asset.status} = 'processing' and ${schema.asset.storageKey} is not null then 'failed' else ${schema.asset.status} end`;
  }

  return sql`case when (${schema.asset.status} = 'processing' or ${schema.asset.status} = 'failed') and ${schema.asset.storageKey} is not null then 'active' else ${schema.asset.status} end`;
}

/**
 * The asset status once a retry actually starts converting it again: a previous `failed` becomes
 * `processing`, since work has resumed and the Failed badge would otherwise persist throughout the
 * retry; `archived` is left alone, since a user's own archive decision outlives an automatic retry.
 */
function statusAfterClaimedForEncode() {
  return sql`case when ${schema.asset.status} = 'failed' then 'processing' else ${schema.asset.status} end`;
}

/**
 * Records where an asset's HLS encode got to. A `failed` or `skipped` encode also makes the uploaded
 * video active, since nothing else will.
 */
export async function setAssetHlsStatus(
  assetId: string,
  orgId: string,
  hlsStatus: AssetHlsStatus,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    const isUnfinished = hlsStatus === 'failed' || hlsStatus === 'skipped';

    await dbClient
      .update(schema.asset)
      .set({
        hlsStatus,
        updatedAt: new Date().toISOString(),
        ...(isUnfinished ? { status: statusAfterUnfinishedEncode(hlsStatus as 'failed' | 'skipped') } : {})
      })
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)));
  } catch (error) {
    console.error('setAssetHlsStatus error:', error);
    throw new Error(`Failed to set asset HLS status: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Puts a `converting` asset back to `pending`, but only while `attempt` is still
 * the one that claimed it, so a dispatch that lost its claim cannot reset the
 * attempt that replaced it.
 */
export async function releaseConvertingClaim(
  assetId: string,
  orgId: string,
  attempt: number,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.asset)
      .set({ hlsStatus: 'pending', updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          eq(schema.asset.hlsStatus, 'converting'),
          eq(schema.asset.hlsAttempt, attempt)
        )
      );
  } catch (error) {
    console.error('releaseConvertingClaim error:', error);
    throw new Error(`Failed to release HLS claim: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Holds a transaction-scoped lock on an organization's HLS encodes, so the
 * media-hls worker's capacity count and asset claim can be serialized into
 * one atomic decision instead of two separate round-trips. Keyed with a
 * different salt than `lockAssetMediaJobs`'s asset-scoped lock so the two
 * keyspaces can't collide. Released when `dbClient`'s transaction ends.
 */
export async function lockOrgHlsEncodes(orgId: string, dbClient: DbOrTxClient): Promise<void> {
  try {
    await dbClient.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId}, 1))`);
  } catch (error) {
    console.error('lockOrgHlsEncodes error:', error);
    throw new Error('Failed to lock organization HLS encodes');
  }
}

/**
 * Claim an asset for conversion, so two dispatchers cannot encode the same one.
 * A claim older than 30 minutes is reclaimable: the encoder is a disposable
 * machine, so a lost claim means the machine died rather than that it is busy.
 * Every claim bumps `hlsAttempt`, which scopes the encoder's callback token to
 * this attempt alone.
 */
export async function claimAssetForHlsEncode(
  assetId: string,
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [claimed] = await dbClient
      .update(schema.asset)
      .set({
        hlsStatus: 'converting',
        status: statusAfterClaimedForEncode(),
        hlsAttempt: sql`${schema.asset.hlsAttempt} + 1`,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          sql`(${schema.asset.hlsStatus} IN ('none', 'pending', 'failed') OR (${schema.asset.hlsStatus} = 'converting' AND ${schema.asset.updatedAt} < now() - interval '30 minutes'))`,
          sql`${schema.asset.hlsManifestKey} IS NULL`
        )
      )
      .returning();

    return claimed || null;
  } catch (error) {
    console.error('claimAssetForHlsEncode error:', error);
    throw new Error(
      `Failed to claim asset for HLS encode: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Counts this organization's assets currently claimed for HLS encoding
 * (`hls_status = 'converting'`), using the same 30-minute staleness window
 * `claimAssetForHlsEncode` already uses so a crashed encoder machine can't
 * wedge the organization's slot open forever. Used by the `media-hls`
 * dispatcher to cap concurrent Fly machines per organization.
 */
export async function countConvertingHlsEncodesForOrg(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ value: count() })
      .from(schema.asset)
      .where(
        and(
          eq(schema.asset.organizationId, orgId),
          eq(schema.asset.hlsStatus, 'converting'),
          sql`${schema.asset.updatedAt} >= now() - interval '30 minutes'`
        )
      );

    return row?.value ?? 0;
  } catch (error) {
    console.error('countConvertingHlsEncodesForOrg error:', error);
    throw new Error(
      `Failed to count converting HLS encodes for organization: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Refresh a converting asset's `updatedAt` so a long encode is not reclaimed by
 * the stale-claim window, without being able to move a finished or failed asset
 * back to `converting`. Returns false when the job's attempt no longer owns the asset.
 */
export async function touchConvertingAsset(
  assetId: string,
  orgId: string,
  attempt: number,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const [touched] = await dbClient
      .update(schema.asset)
      .set({ updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          eq(schema.asset.hlsStatus, 'converting'),
          eq(schema.asset.hlsAttempt, attempt)
        )
      )
      .returning();

    return Boolean(touched);
  } catch (error) {
    console.error('touchConvertingAsset error:', error);
    throw new Error(`Failed to touch converting asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Mark a conversion failed, conditional on the asset still being `converting`,
 * so a superseded job's failure cannot un-ready an asset another job finalized, and on
 * the attempt still being current, so an earlier attempt cannot fail a re-queued one.
 */
export async function failConvertingAsset(
  assetId: string,
  orgId: string,
  attempt: number,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const [failed] = await dbClient
      .update(schema.asset)
      .set({ hlsStatus: 'failed', status: statusAfterUnfinishedEncode('failed'), updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          eq(schema.asset.hlsStatus, 'converting'),
          eq(schema.asset.hlsAttempt, attempt)
        )
      )
      .returning();

    return Boolean(failed);
  } catch (error) {
    console.error('failConvertingAsset error:', error);
    throw new Error(`Failed to fail converting asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Marks an HLS encode failed unless another dispatch already owns the
 * asset's current state — `ready` (a conversion already completed) or
 * `converting` (a claim this dispatch never made, since it never bumped
 * `hlsAttempt`, is in flight right now). A dispatch that exhausts its
 * capacity-wait budget without ever claiming — e.g. an operator's replay of
 * a stale dead-letter row that has since finalized or been reclaimed by a
 * newer dispatch — must not be able to stomp on either.
 */
export async function failHlsEncodeUnlessReady(
  assetId: string,
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const [failed] = await dbClient
      .update(schema.asset)
      .set({ hlsStatus: 'failed', status: statusAfterUnfinishedEncode('failed'), updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          ne(schema.asset.hlsStatus, 'ready'),
          ne(schema.asset.hlsStatus, 'converting')
        )
      )
      .returning();

    return Boolean(failed);
  } catch (error) {
    console.error('failHlsEncodeUnlessReady error:', error);
    throw new Error(`Failed to fail HLS encode: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Fail assets left mid-encode.
 *
 * A machine that dies takes its job with it: no `/fail` ever arrives, and the
 * asset would sit in `converting` indefinitely, invisible because the raw
 * upload still plays. Sweeping them to `failed` is what makes the loss
 * reportable rather than silent.
 */
export async function reapStuckHlsEncodes(
  staleBeforeIso: string,
  dbClient: DbOrTxClient = db
): Promise<Pick<TAsset, 'id' | 'organizationId'>[]> {
  try {
    return await dbClient
      .update(schema.asset)
      .set({ hlsStatus: 'failed', status: statusAfterUnfinishedEncode('failed'), updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.asset.hlsStatus, 'converting'),
          lt(schema.asset.updatedAt, staleBeforeIso),
          sql`${schema.asset.hlsManifestKey} IS NULL`
        )
      )
      .returning({ id: schema.asset.id, organizationId: schema.asset.organizationId });
  } catch (error) {
    console.error('reapStuckHlsEncodes error:', error);
    throw new Error('Failed to reap stuck HLS encodes');
  }
}

export interface FinalizeServerHlsInput {
  manifestKey: string;
  audioKey: string | null;
  metadata: Record<string, unknown>;
}

/**
 * Record the finished ladder. Conditional on the asset still being `converting`
 * under the same attempt, so a superseded or reclaimed job cannot overwrite a
 * newer result.
 */
export async function finalizeServerHls(
  assetId: string,
  orgId: string,
  attempt: number,
  input: FinalizeServerHlsInput,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [updated] = await dbClient
      .update(schema.asset)
      .set({
        hlsManifestKey: input.manifestKey,
        hlsAudioKey: input.audioKey,
        hlsStatus: 'ready',
        status: 'active',
        metadata: sql`coalesce(${schema.asset.metadata}, '{}'::jsonb) || ${JSON.stringify(input.metadata)}::jsonb`,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          eq(schema.asset.hlsStatus, 'converting'),
          eq(schema.asset.hlsAttempt, attempt)
        )
      )
      .returning();

    return updated || null;
  } catch (error) {
    console.error('finalizeServerHls error:', error);
    throw new Error(`Failed to finalize server HLS: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Record that an upload's bytes arrived, so the media pipeline can find them. */
export async function markAssetUploadComplete(
  assetId: string,
  orgId: string,
  storageKey: string,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [updated] = await dbClient
      .update(schema.asset)
      .set({ storageKey, hlsStatus: 'pending', updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          sql`${schema.asset.storageKey} IS NULL`
        )
      )
      .returning();

    return updated || null;
  } catch (error) {
    console.error('markAssetUploadComplete error:', error);
    throw new Error(
      `Failed to mark asset upload complete: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Video imports from a link whose processing has not been accepted yet, keyed on `metadata.import`. Their download may
 * already be recorded, and such a video can be `active` when its encode ended before its other processing was queued,
 * or `failed` when its separately queued HLS encode gave up — either way the import itself still needs resuming.
 */
function unfinishedVideoImportCondition() {
  return and(
    eq(schema.asset.kind, 'video'),
    or(
      eq(schema.asset.status, 'processing'),
      and(inArray(schema.asset.status, ['active', 'failed']), isNotNull(schema.asset.storageKey))
    ),
    sql`${schema.asset.metadata} ? 'import'`
  );
}

function pendingVideoImportCondition() {
  return and(unfinishedVideoImportCondition(), sql`${schema.asset.storageKey} IS NULL`);
}

/**
 * Transaction-scoped advisory lock that serializes reserving video imports for one organization, so two
 * requests cannot both count the same free slot. Salted apart from the media job locks.
 */
export async function lockOrgVideoImports(orgId: string, dbClient: DbOrTxClient): Promise<void> {
  try {
    await dbClient.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId}, 2))`);
  } catch (error) {
    console.error('lockOrgVideoImports error:', error);
    throw new Error(`Failed to lock video imports: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Serializes queueing one import's download, so of two requests for it only the first queues it and the attempt id of
 * a running download never changes. Held only by that import's requests, so a slow queue never holds up the
 * organization's other imports. Released when the transaction ends.
 */
export async function lockVideoImportAsset(assetId: string, dbClient: DbOrTxClient): Promise<void> {
  try {
    await dbClient.execute(sql`select pg_advisory_xact_lock(hashtextextended(${assetId}, 3))`);
  } catch (error) {
    console.error('lockVideoImportAsset error:', error);
    throw new Error(`Failed to lock video import: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** How many video imports from a link the organization has queued or downloading. */
export async function countPendingVideoImports(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.asset)
      .where(and(eq(schema.asset.organizationId, orgId), pendingVideoImportCondition()));

    return row?.count ?? 0;
  } catch (error) {
    console.error('countPendingVideoImports error:', error);
    throw new Error(
      `Failed to count pending video imports: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * How many of the organization's video imports, other than `exceptAssetId`, a worker claimed for downloading at or
 * after `claimedSince` and has not finished downloading.
 */
export async function countDownloadingVideoImports(
  orgId: string,
  exceptAssetId: string,
  claimedSince: string,
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.asset)
      .where(
        and(
          eq(schema.asset.organizationId, orgId),
          ne(schema.asset.id, exceptAssetId),
          pendingVideoImportCondition(),
          sql`${schema.asset.metadata} -> 'import' ->> 'state' = 'downloading'`,
          gte(schema.asset.updatedAt, claimedSince)
        )
      );

    return row?.count ?? 0;
  } catch (error) {
    console.error('countDownloadingVideoImports error:', error);
    throw new Error(
      `Failed to count downloading video imports: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** The organization's unfinished import of the link with this hash, or null. */
export async function findPendingVideoImportBySource(
  orgId: string,
  sourceHash: string,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [pending] = await dbClient
      .select()
      .from(schema.asset)
      .where(
        and(
          eq(schema.asset.organizationId, orgId),
          pendingVideoImportCondition(),
          sql`${schema.asset.metadata} -> 'import' ->> 'sourceHash' = ${sourceHash}`
        )
      )
      .limit(1);

    return pending ?? null;
  } catch (error) {
    console.error('findPendingVideoImportBySource error:', error);
    throw new Error(`Failed to find pending video import: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Refreshes when an unfinished import of the link was last touched and returns it, or null when none is waiting.
 * Callers hold the organization's video import lock so a stale sweep cannot remove it while it is requeued.
 */
export async function touchPendingVideoImportBySource(
  orgId: string,
  sourceHash: string,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const updatedAt = new Date().toISOString();
    const [pending] = await dbClient
      .update(schema.asset)
      .set({ updatedAt })
      .where(
        and(
          eq(schema.asset.organizationId, orgId),
          unfinishedVideoImportCondition(),
          sql`${schema.asset.metadata} -> 'import' ->> 'sourceHash' = ${sourceHash}`
        )
      )
      .returning();

    return pending ?? null;
  } catch (error) {
    console.error('touchPendingVideoImportBySource error:', error);
    throw new Error(
      `Failed to mark pending video import as queued: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export type TVideoImportCursor = { updatedAt: string; id: string };

/** Video imports from a link last touched before `updatedBefore`, oldest first, optionally after a cursor. */
export async function listStaleVideoImports(
  updatedBefore: string,
  limit: number,
  cursor?: TVideoImportCursor,
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string; organizationId: string; updatedAt: string | null }>> {
  try {
    const cursorCondition = cursor
      ? or(
          gt(schema.asset.updatedAt, cursor.updatedAt),
          and(eq(schema.asset.updatedAt, cursor.updatedAt), gt(schema.asset.id, cursor.id))
        )
      : undefined;

    return await dbClient
      .select({ id: schema.asset.id, organizationId: schema.asset.organizationId, updatedAt: schema.asset.updatedAt })
      .from(schema.asset)
      .where(and(unfinishedVideoImportCondition(), lt(schema.asset.updatedAt, updatedBefore), cursorCondition))
      .orderBy(asc(schema.asset.updatedAt), asc(schema.asset.id))
      .limit(limit);
  } catch (error) {
    console.error('listStaleVideoImports error:', error);
    throw new Error(`Failed to list stale video imports: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Deletes a video import that never finished downloading. A row whose file was already recorded is
 * left alone, so a late cleanup cannot remove a completed video. With `untouchedSince`, so is a row updated
 * after it. Returns the deleted row, or null.
 */
export async function deletePendingVideoImport(
  assetId: string,
  orgId: string,
  untouchedSince?: string,
  dbClient: DbOrTxClient = db,
  expectedAttemptId?: string
): Promise<TAsset | null> {
  try {
    const [deleted] = await dbClient
      .delete(schema.asset)
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          pendingVideoImportCondition(),
          untouchedSince ? lt(schema.asset.updatedAt, untouchedSince) : undefined,
          expectedAttemptId
            ? sql`${schema.asset.metadata} -> 'import' ->> 'attemptId' = ${expectedAttemptId}`
            : undefined
        )
      )
      .returning();

    return deleted || null;
  } catch (error) {
    console.error('deletePendingVideoImport error:', error);
    throw new Error(
      `Failed to delete pending video import: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Merges `patch` into an import's marker and returns the updated row, or null when the asset is gone or no
 * longer an import, so a late claim can't turn a finished video back into an unfinished one.
 */
export async function patchVideoImportMarker(
  assetId: string,
  orgId: string,
  patch: Record<string, unknown>,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [updated] = await dbClient
      .update(schema.asset)
      .set({
        metadata: sql`jsonb_set(${schema.asset.metadata}, '{import}', (${schema.asset.metadata} -> 'import') || ${JSON.stringify(patch)}::jsonb)`,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          sql`${schema.asset.metadata} ? 'import'`
        )
      )
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('patchVideoImportMarker error:', error);
    throw new Error(`Failed to update video import: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Records the file an import downloaded, only while `executionId` still holds the import. Returns null when
 * another execution took over, the import already finished, or the asset is gone.
 */
export async function recordVideoImportSource(
  assetId: string,
  orgId: string,
  executionId: string,
  source: { storageKey: string; byteSize: number; mimeType: string },
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [updated] = await dbClient
      .update(schema.asset)
      .set({ ...source, updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.asset.id, assetId),
          eq(schema.asset.organizationId, orgId),
          sql`${schema.asset.metadata} -> 'import' ->> 'executionId' = ${executionId}`
        )
      )
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('recordVideoImportSource error:', error);
    throw new Error(
      `Failed to record video import source: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Removes one top-level key from `assets.metadata`, leaving the rest of the column as it is. */
export async function removeAssetMetadataKey(
  assetId: string,
  orgId: string,
  key: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.asset)
      .set({
        metadata: sql`coalesce(${schema.asset.metadata}, '{}'::jsonb) - ${key}::text`,
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)));
  } catch (error) {
    console.error('removeAssetMetadataKey error:', error);
    throw new Error(`Failed to remove asset metadata key: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface FinalizeHls1080Input {
  byteSize: number;
  metadata: Record<string, unknown>;
}

export async function finalizeHls1080Rendition(
  assetId: string,
  orgId: string,
  input: FinalizeHls1080Input,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [updated] = await dbClient
      .update(schema.asset)
      .set({
        byteSize: input.byteSize,
        metadata: input.metadata,
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('finalizeHls1080Rendition error:', error);
    throw new Error(
      `Failed to finalize HLS 1080p rendition: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function archiveAsset(
  assetId: string,
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<TAsset | null> {
  try {
    const [updated] = await dbClient
      .update(schema.asset)
      .set({ status: 'archived', updatedAt: new Date().toISOString() })
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('archiveAsset error:', error);
    throw new Error(`Failed to archive asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function deleteAsset(assetId: string, orgId: string, dbClient: DbOrTxClient = db): Promise<TAsset | null> {
  try {
    const [deleted] = await dbClient
      .delete(schema.asset)
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)))
      .returning();

    return deleted || null;
  } catch (error) {
    console.error('deleteAsset error:', error);
    throw new Error(`Failed to delete asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Takes the row lock a delete needs. A usage insert references the asset and waits behind this lock, so a usage
 * check made after it cannot miss a lesson that is committing the asset at the same moment.
 * @returns false when the asset does not exist in the organization.
 */
export async function lockAssetForDelete(
  assetId: string,
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ id: schema.asset.id })
      .from(schema.asset)
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)))
      .for('update');

    return Boolean(row);
  } catch (error) {
    console.error('lockAssetForDelete error:', error);
    throw new Error(`Failed to lock asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Reads an asset and keeps it from being deleted until the transaction ends, so what is placed still exists when its
 * usage is saved.
 */
export async function lockAssetForUsage(
  assetId: string,
  orgId: string,
  dbClient: DbOrTxClient
): Promise<TAsset | null> {
  try {
    const [asset] = await dbClient
      .select()
      .from(schema.asset)
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, orgId)))
      .for('key share');

    return asset ?? null;
  } catch (error) {
    console.error('lockAssetForUsage error:', error);
    throw new Error(`Failed to lock asset: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function createAssetUsage(values: TNewAssetUsage, dbClient: DbOrTxClient = db): Promise<TAssetUsage> {
  try {
    const slotType = values.slotType ?? 'lesson_video';
    const [created] = await dbClient
      .insert(schema.assetUsage)
      .values({ ...values, slotType })
      .onConflictDoNothing({
        target: [
          schema.assetUsage.assetId,
          schema.assetUsage.targetType,
          schema.assetUsage.targetId,
          schema.assetUsage.slotType,
          schema.assetUsage.slotKey
        ]
      })
      .returning();

    if (created) {
      return created;
    }

    const [existing] = await dbClient
      .select()
      .from(schema.assetUsage)
      .where(
        and(
          eq(schema.assetUsage.assetId, values.assetId),
          eq(schema.assetUsage.targetType, values.targetType),
          eq(schema.assetUsage.targetId, values.targetId),
          eq(schema.assetUsage.slotType, slotType),
          values.slotKey == null
            ? sql`${schema.assetUsage.slotKey} is null`
            : eq(schema.assetUsage.slotKey, values.slotKey)
        )
      )
      .limit(1);

    if (!existing) {
      throw new Error('Failed to create or get asset usage');
    }

    return existing;
  } catch (error) {
    console.error('createAssetUsage error:', error);
    throw new Error(`Failed to create asset usage: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Create an asset and its first usage in one transaction. This keeps the
 * asset table and polymorphic usage table consistent when attachment fails.
 */
export async function createAssetAndUsage(
  assetValues: TNewAsset,
  usageValues: Omit<TNewAssetUsage, 'assetId'>,
  dbClient: DbOrTxClient = db
): Promise<{ asset: TAsset; usage: TAssetUsage }> {
  return dbClient.transaction(async (tx) => {
    const asset = await createOrGetAssetByStorageKey(assetValues, tx);
    const alreadyAttached = await assetUsageExistsForTarget(
      asset.id,
      assetValues.organizationId,
      usageValues.targetType,
      usageValues.targetId,
      tx
    );

    if (alreadyAttached) {
      throw new AssetUsageAlreadyExistsError();
    }

    const usage = await createAssetUsage({ ...usageValues, assetId: asset.id }, tx);

    return { asset, usage };
  });
}

export async function deleteAssetUsage(
  orgId: string,
  assetId: string,
  input: AssetDetachInput,
  dbClient: DbOrTxClient = db
): Promise<TAssetUsage | null> {
  try {
    const conditions: SQL[] = [eq(schema.assetUsage.organizationId, orgId), eq(schema.assetUsage.assetId, assetId)];

    if (input.usageId) {
      conditions.push(eq(schema.assetUsage.id, input.usageId));
    } else {
      if (!input.targetType || !input.targetId || !input.slotType) {
        throw new Error('usageId or targetType/targetId/slotType is required');
      }

      conditions.push(eq(schema.assetUsage.targetType, input.targetType));
      conditions.push(eq(schema.assetUsage.targetId, input.targetId));
      conditions.push(eq(schema.assetUsage.slotType, input.slotType));

      if (input.slotKey == null) {
        conditions.push(sql`${schema.assetUsage.slotKey} is null`);
      } else {
        conditions.push(eq(schema.assetUsage.slotKey, input.slotKey));
      }

      if (input.position == null) {
        conditions.push(sql`${schema.assetUsage.position} is null`);
      } else {
        conditions.push(eq(schema.assetUsage.position, input.position));
      }
    }

    const [deleted] = await dbClient
      .delete(schema.assetUsage)
      .where(and(...conditions))
      .returning();

    return deleted || null;
  } catch (error) {
    console.error('deleteAssetUsage error:', error);
    throw new Error(`Failed to delete asset usage: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Remove every usage row pointing at a given polymorphic target (e.g. all
 * usages of a lesson that is being deleted). `asset_usages.target_id` has no
 * foreign key to the target table, so deleting the target does not cascade
 * here — callers must prune explicitly to avoid orphaned usage rows. Returns
 * the number of rows removed.
 */
export async function deleteAssetUsagesByTarget(
  targetType: string,
  targetId: string,
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    const deleted = await dbClient
      .delete(schema.assetUsage)
      .where(and(eq(schema.assetUsage.targetType, targetType), eq(schema.assetUsage.targetId, targetId)))
      .returning({ id: schema.assetUsage.id });

    return deleted.length;
  } catch (error) {
    console.error('deleteAssetUsagesByTarget error:', error);
    throw new Error(
      `Failed to delete asset usages by target: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Removes the usages a target holds in the given slots, leaving its other slots
 * untouched. Returns the number of rows removed.
 */
export async function deleteAssetUsagesByTargetSlots(
  targetType: string,
  targetId: string,
  slotTypes: string[],
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    if (slotTypes.length === 0) return 0;

    const deleted = await dbClient
      .delete(schema.assetUsage)
      .where(
        and(
          eq(schema.assetUsage.targetType, targetType),
          eq(schema.assetUsage.targetId, targetId),
          inArray(schema.assetUsage.slotType, slotTypes)
        )
      )
      .returning({ id: schema.assetUsage.id });

    return deleted.length;
  } catch (error) {
    console.error('deleteAssetUsagesByTargetSlots error:', error);
    throw new Error(
      `Failed to delete asset usages by target slots: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function listAssetUsagesByAsset(assetId: string, orgId: string): Promise<TAssetUsage[]> {
  try {
    return await db
      .select()
      .from(schema.assetUsage)
      .where(and(eq(schema.assetUsage.assetId, assetId), eq(schema.assetUsage.organizationId, orgId)))
      .orderBy(asc(schema.assetUsage.targetType), asc(schema.assetUsage.slotType), asc(schema.assetUsage.createdAt));
  } catch (error) {
    console.error('listAssetUsagesByAsset error:', error);
    throw new Error(`Failed to list asset usages: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function assetUsageExistsForTarget(
  assetId: string,
  orgId: string,
  targetType: string,
  targetId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const [existing] = await dbClient
      .select({ id: schema.assetUsage.id })
      .from(schema.assetUsage)
      .where(
        and(
          eq(schema.assetUsage.assetId, assetId),
          eq(schema.assetUsage.organizationId, orgId),
          eq(schema.assetUsage.targetType, targetType),
          eq(schema.assetUsage.targetId, targetId)
        )
      )
      .limit(1);

    return Boolean(existing);
  } catch (error) {
    console.error('assetUsageExistsForTarget error:', error);
    throw new Error(
      `Failed to check asset usage for target: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** The course of a lesson, activity, exercise or question, or null when the organization has no such course that is not deleted. */
export async function getCourseIdOfAssetTarget(
  orgId: string,
  target: { targetType: string; targetId: string },
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  const isCourseOfTarget = courseOfAssetTargetCondition(target);
  if (!isCourseOfTarget) return null;

  try {
    const [found] = await dbClient
      .select({ courseId: schema.course.id })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .where(and(eq(schema.group.organizationId, orgId), ne(schema.course.status, 'DELETED'), isCourseOfTarget))
      .limit(1);

    return found?.courseId ?? null;
  } catch (error) {
    console.error('getCourseIdOfAssetTarget error:', error);
    throw new Error(
      `Failed to get the course of an asset target: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

function courseOfAssetTargetCondition({ targetType, targetId }: { targetType: string; targetId: string }): SQL | null {
  if (targetType === 'question') {
    const questionId = Number(targetId);
    if (!Number.isSafeInteger(questionId)) return null;

    return inArray(
      schema.course.id,
      db
        .select({ courseId: schema.exercise.courseId })
        .from(schema.question)
        .innerJoin(schema.exercise, eq(schema.exercise.id, schema.question.exerciseId))
        .where(eq(schema.question.id, questionId))
    );
  }

  const targetTables = { lesson: schema.lesson, exercise: schema.exercise, activity: schema.courseActivity };
  const table = targetTables[targetType as keyof typeof targetTables];
  if (!table || !isValidUuid(targetId)) return null;

  return inArray(schema.course.id, db.select({ courseId: table.courseId }).from(table).where(eq(table.id, targetId)));
}

export async function countAssetUsagesByAsset(assetId: string, orgId: string): Promise<number> {
  try {
    const [result] = await db
      .select({ count: count(schema.assetUsage.id) })
      .from(schema.assetUsage)
      .where(and(eq(schema.assetUsage.assetId, assetId), eq(schema.assetUsage.organizationId, orgId)));

    return Number(result?.count ?? 0);
  } catch (error) {
    console.error('countAssetUsagesByAsset error:', error);
    throw new Error(`Failed to count asset usages: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function listAssetsForExport(
  orgId: string,
  options: { includeArchived?: boolean; includeExternal?: boolean } = {}
): Promise<Array<TAsset & { usageCount: number; usages: TAssetUsage[] }>> {
  try {
    const conditions: SQL[] = [eq(schema.asset.organizationId, orgId)];

    if (!options.includeArchived) {
      conditions.push(ne(schema.asset.status, 'archived'));
    }

    if (!options.includeExternal) {
      conditions.push(eq(schema.asset.isExternal, false));
    }

    const assets = await db
      .select()
      .from(schema.asset)
      .where(and(...conditions))
      .orderBy(desc(schema.asset.createdAt));

    if (!assets.length) {
      return [];
    }

    const assetIds = assets.map((item) => item.id);
    const usages = await db
      .select()
      .from(schema.assetUsage)
      .where(and(eq(schema.assetUsage.organizationId, orgId), inArray(schema.assetUsage.assetId, assetIds)));

    const usageByAsset = new Map<string, TAssetUsage[]>();
    for (const usage of usages) {
      const existing = usageByAsset.get(usage.assetId) || [];
      existing.push(usage);
      usageByAsset.set(usage.assetId, existing);
    }

    return assets.map((item) => {
      const itemUsages = usageByAsset.get(item.id) || [];
      return {
        ...item,
        usageCount: itemUsages.length,
        usages: itemUsages
      };
    });
  } catch (error) {
    console.error('listAssetsForExport error:', error);
    throw new Error(`Failed to list assets for export: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Bytes the organization stores in its media library: uploaded (non-external) assets that are not archived.
 * This is the figure the plan storage limit is measured against.
 */
export async function sumOrganizationStorageBytes(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({
        totalBytes: sql<number>`coalesce(sum(${schema.asset.byteSize}), 0)::bigint`.as('total_bytes')
      })
      .from(schema.asset)
      .where(
        and(
          eq(schema.asset.organizationId, orgId),
          eq(schema.asset.isExternal, false),
          ne(schema.asset.status, 'archived'),
          sql`coalesce(${schema.asset.metadata}->>'source', '') <> 'exercise_video_recording'`
        )
      );

    return Number(row?.totalBytes ?? 0);
  } catch (error) {
    console.error('sumOrganizationStorageBytes error:', error);
    throw new Error(`Failed to sum organization storage: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getAssetStorageSummaryByOrg(
  orgId: string,
  options: { includeArchived?: boolean; includeExternal?: boolean } = {}
): Promise<AssetStorageSummary> {
  try {
    const conditions: SQL[] = [eq(schema.asset.organizationId, orgId)];

    if (!options.includeArchived) {
      conditions.push(ne(schema.asset.status, 'archived'));
    }

    if (!options.includeExternal) {
      conditions.push(eq(schema.asset.isExternal, false));
    }

    const grouped = await db
      .select({
        kind: schema.asset.kind,
        bytes: sql<number>`coalesce(sum(${schema.asset.byteSize}), 0)::bigint`.as('bytes')
      })
      .from(schema.asset)
      .where(and(...conditions))
      .groupBy(schema.asset.kind);

    const [totalRow] = await db
      .select({
        totalBytes: sql<number>`coalesce(sum(${schema.asset.byteSize}), 0)::bigint`.as('total_bytes'),
        internalBytes:
          sql<number>`coalesce(sum(case when ${schema.asset.isExternal} = false then ${schema.asset.byteSize} else 0 end), 0)::bigint`.as(
            'internal_bytes'
          ),
        externalAssetCount:
          sql<number>`coalesce(sum(case when ${schema.asset.isExternal} = true then 1 else 0 end), 0)::int`.as(
            'external_asset_count'
          )
      })
      .from(schema.asset)
      .where(and(...conditions));

    const bytesByKind: Record<string, number> = {};
    for (const row of grouped) {
      bytesByKind[row.kind || 'unknown'] = Number(row.bytes ?? 0);
    }

    const scormVersionBytes = await getScormVersionBytesByOrg(orgId, options, db);
    const scormAssetBytes = bytesByKind['scorm'] ?? 0;
    bytesByKind['scorm'] = scormVersionBytes;

    return {
      totalBytes: Number(totalRow?.totalBytes ?? 0) - scormAssetBytes + scormVersionBytes,
      internalBytes: Number(totalRow?.internalBytes ?? 0) - scormAssetBytes + scormVersionBytes,
      externalAssetCount: Number(totalRow?.externalAssetCount ?? 0),
      bytesByKind
    };
  } catch (error) {
    console.error('getAssetStorageSummaryByOrg error:', error);
    throw new Error(`Failed to get asset storage summary: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * SCORM assets keep `byte_size` unused; their storage is the ZIP plus the
 * extracted files recorded on each package version row.
 */
async function getScormVersionBytesByOrg(
  orgId: string,
  options: { includeArchived?: boolean; includeExternal?: boolean },
  dbClient: DbOrTxClient
): Promise<number> {
  const conditions: SQL[] = [eq(schema.asset.organizationId, orgId), eq(schema.asset.kind, 'scorm')];

  if (!options.includeArchived) {
    conditions.push(ne(schema.asset.status, 'archived'));
  }

  if (!options.includeExternal) {
    conditions.push(eq(schema.asset.isExternal, false));
  }

  const [row] = await dbClient
    .select({
      bytes:
        sql<number>`coalesce(sum(coalesce(${schema.contentPackageVersion.zipBytes}, 0) + coalesce(${schema.contentPackageVersion.extractedBytes}, 0)), 0)::bigint`.as(
          'bytes'
        )
    })
    .from(schema.contentPackageVersion)
    .innerJoin(schema.asset, eq(schema.asset.id, schema.contentPackageVersion.assetId))
    .where(and(...conditions));

  return Number(row?.bytes ?? 0);
}

export type AssetRow = InferSelectModel<typeof schema.asset>;
export type AssetUsageRow = InferSelectModel<typeof schema.assetUsage>;

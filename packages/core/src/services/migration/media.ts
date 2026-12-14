import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

import { getMigrationAssetByStorageKey } from '@cio/db/queries/migration';
import type { TAsset } from '@cio/db/types';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { getStorageConfig } from '../../config/storage';
import { getUploadLimits } from '../../config/upload-limits';
import { headS3ObjectSize, uploadToS3 } from '../../utils/s3';
import { createAssetFromUploadService } from '../assets/assets';
import {
  defaultRemoteMediaDeps,
  fetchRemoteMedia,
  RemoteMediaError,
  type TRemoteMediaDeps
} from '../assets/remote-media';

type TPackageCourse = TMigrationConvertedPackage['courses'][number];
type TMediaKind = 'video' | 'document' | 'image';
type TMediaRef = { url?: string; archivePath?: string; kind: TMediaKind; sourceId?: string; sha256?: string };

/** Where a copied file now lives. Videos and documents are assets; images sit in the public media bucket. */
export type TResolvedMigrationMedia =
  | { kind: 'video' | 'document'; asset: TAsset; sourceId: string }
  | { kind: 'image'; url: string };

export type TMigrationCourseMedia = Map<string, TResolvedMigrationMedia>;

const TIMEOUT_MS: Record<TMediaKind, number> = { video: 30 * 60_000, document: 2 * 60_000, image: 60_000 };

/** Time a run may spend downloading media, counted from the run's start so a retried job keeps the same deadline. */
export const MIGRATION_MEDIA_BUDGET_MS = 2 * 60 * 60_000;
export const MIGRATION_MEDIA_CONCURRENCY = { total: 4, perHost: 2 };

const BUDGET_SPENT = "the run's media time budget ran out";

export function migrationVideoType(link: string) {
  const host = new URL(link).hostname.replace(/^www\./, '');
  if (host === 'youtube.com' || host === 'youtu.be' || host.endsWith('.youtube.com')) return 'youtube';
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) return 'vimeo';

  return 'generic';
}

/** Identity of a remote file: the same URL (and checksum, when given) is copied once per organization. */
export function migrationMediaKey(media: { url?: string; kind: string; sha256?: string }) {
  return media.url ? `${media.kind}|${media.url}|${media.sha256 ?? ''}` : null;
}

/** Media the run copies: https files, except YouTube and Vimeo videos, which stay links. */
function copyableMedia(course: TPackageCourse): Array<TMediaRef & { url: string }> {
  const refs: Array<TMediaRef | undefined> = [
    course.bannerImage,
    ...course.lessons.flatMap((lesson) => lesson.blocks.map((block) => ('media' in block ? block.media : undefined)))
  ];

  return refs.filter(
    (ref): ref is TMediaRef & { url: string } =>
      Boolean(ref?.url) && !(ref!.kind === 'video' && migrationVideoType(ref!.url!) !== 'generic')
  );
}

function bucketFor(kind: TMediaKind) {
  const config = getStorageConfig();
  if (kind === 'video') return config.bucketVideos;

  return kind === 'document' ? config.bucketDocuments : config.bucketMedia;
}

function maxBytesFor(kind: TMediaKind) {
  const limits = getUploadLimits();
  if (kind === 'video') return limits.videoBytes;

  return kind === 'document' ? limits.documentBytes : limits.imageBytes;
}

/** A fixed key per organization, source system and file, so a re-run or a retried job finds the copy. */
function storageKeyFor(organizationId: string, sourceSystem: string, key: string, url: string) {
  const digest = createHash('sha256').update(`${organizationId}\n${sourceSystem}\n${key}`).digest('hex').slice(0, 32);
  const last = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
  const name = last
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^[-.]+/, '')
    .slice(-80);

  return { digest, storageKey: `${organizationId}/migration-${digest}${name ? `-${name}` : ''}` };
}

async function copyOne(
  input: {
    organizationId: string;
    actorProfileId: string;
    sourceSystem: string;
    deps: TRemoteMediaDeps;
    deadline: number;
  },
  media: TMediaRef & { url: string },
  key: string
): Promise<TResolvedMigrationMedia> {
  const { digest, storageKey } = storageKeyFor(input.organizationId, input.sourceSystem, key, media.url);
  const sourceId = media.sourceId ?? `url:${digest}`;
  const mediaBase = getStorageConfig().mediaPublicBaseUrl?.replace(/\/$/, '');

  if (media.kind === 'image') {
    if (!mediaBase) throw new RemoteMediaError('URL_NOT_ALLOWED', 'image storage has no public address');
    if ((await headS3ObjectSize(bucketFor('image'), storageKey)) !== null) {
      return { kind: 'image', url: `${mediaBase}/${storageKey}` };
    }
  } else {
    const existing = await getMigrationAssetByStorageKey(input.organizationId, storageKey);
    if (existing?.status === 'active') return { kind: media.kind, asset: existing, sourceId };
    if (existing) throw new RemoteMediaError('URL_NOT_ALLOWED', 'its copy was archived in ClassroomIO');
  }

  const remaining = input.deadline - Date.now();
  if (remaining <= 0) throw new RemoteMediaError('TIMEOUT', BUDGET_SPENT);
  const fetched = await fetchRemoteMedia(
    media.url,
    {
      kind: media.kind,
      maxBytes: maxBytesFor(media.kind),
      sha256: media.sha256,
      timeoutMs: Math.min(TIMEOUT_MS[media.kind], remaining)
    },
    input.deps
  ).catch((error) => {
    if (error instanceof RemoteMediaError && error.code === 'TIMEOUT' && Date.now() >= input.deadline) {
      throw new RemoteMediaError('TIMEOUT', BUDGET_SPENT);
    }
    throw error;
  });
  try {
    const uploaded = await uploadToS3({
      Bucket: bucketFor(media.kind),
      Key: storageKey,
      Body: createReadStream(fetched.filePath),
      ContentLength: fetched.byteSize,
      ContentType: fetched.mimeType,
      ...(media.kind === 'image' ? { CacheControl: 'public, max-age=31536000' } : {})
    });
    if (!uploaded.success) throw new Error('Storage upload failed');

    if (media.kind === 'image') return { kind: 'image', url: `${mediaBase}/${storageKey}` };

    const asset = await createAssetFromUploadService(input.organizationId, input.actorProfileId, {
      kind: media.kind,
      provider: 'upload',
      storageProvider: 's3',
      storageKey,
      mimeType: fetched.mimeType,
      byteSize: fetched.byteSize,
      checksum: fetched.sha256,
      title: fetched.fileName,
      isExternal: false,
      metadata: { fileName: fetched.fileName, importedFrom: input.sourceSystem }
    });

    return { kind: media.kind, asset, sourceId };
  } finally {
    await fetched.dispose();
  }
}

/** Runs every item, never more than `total` at once nor more than `perHost` against one host. */
async function runLimited<T>(
  items: T[],
  hostOf: (item: T) => string,
  limits: { total: number; perHost: number },
  work: (item: T) => Promise<void>
) {
  const pending = [...items];
  const perHost = new Map<string, number>();
  let active = 0;

  await new Promise<void>((resolve) => {
    const pump = () => {
      if (pending.length === 0 && active === 0) return resolve();
      for (let i = 0; i < pending.length && active < limits.total; ) {
        const host = hostOf(pending[i]!);
        if ((perHost.get(host) ?? 0) >= limits.perHost) {
          i += 1;
          continue;
        }
        const [item] = pending.splice(i, 1);
        active += 1;
        perHost.set(host, (perHost.get(host) ?? 0) + 1);
        const done = () => {
          active -= 1;
          perHost.set(host, perHost.get(host)! - 1);
          pump();
        };
        work(item!).then(done, done);
      }
    };
    pump();
  });
}

/**
 * Copies a course's remote media into storage before its transaction opens, so no download holds a
 * transaction. A file that cannot be copied stays a link to the original URL and adds a warning (Q1);
 * the warning names only the host, never the full URL.
 */
export async function copyMigrationCourseMedia(input: {
  organizationId: string;
  actorProfileId: string;
  sourceSystem: string;
  course: TPackageCourse;
  /** Epoch ms after which nothing more is downloaded; see MIGRATION_MEDIA_BUDGET_MS. */
  deadline?: number;
  deps?: TRemoteMediaDeps;
}): Promise<{ media: TMigrationCourseMedia; warnings: string[] }> {
  const media: TMigrationCourseMedia = new Map();
  const deps = input.deps ?? defaultRemoteMediaDeps;
  const deadline = input.deadline ?? Date.now() + MIGRATION_MEDIA_BUDGET_MS;
  const unique = new Map<string, TMediaRef & { url: string }>();
  for (const ref of copyableMedia(input.course)) {
    const key = migrationMediaKey(ref)!;
    if (!unique.has(key)) unique.set(key, ref);
  }

  const failures: Array<string | undefined> = [];
  await runLimited(
    [...unique].map(([key, ref], index) => ({ key, ref, index })),
    (item) => new URL(item.ref.url).hostname,
    MIGRATION_MEDIA_CONCURRENCY,
    async ({ key, ref, index }) => {
      try {
        media.set(key, await copyOne({ ...input, deps, deadline }, ref, key));
      } catch (error) {
        const reason = error instanceof RemoteMediaError ? error.message : 'the file could not be stored';
        if (!(error instanceof RemoteMediaError))
          console.error('Migration media copy failed', { kind: ref.kind, error });
        failures[index] =
          `${ref.kind === 'image' ? 'An' : 'A'} ${ref.kind} from ${new URL(ref.url).hostname} was not copied (${reason}); it links to the original`;
      }
    }
  );

  return { media, warnings: failures.filter((warning): warning is string => Boolean(warning)) };
}

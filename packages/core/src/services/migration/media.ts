import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';

import { normalizeZipPath, PackageError } from '@cio/activity-packages';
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
  type TFetchedRemoteMedia,
  type TRemoteMediaDeps
} from '../assets/remote-media';
import { MEDIA_SNIFF_BYTES, sniffMediaType } from '../assets/media-sniff';
import type { TMigrationArchive } from './archive';
import { fileSha256 } from './package-storage';

type TPackageCourse = TMigrationConvertedPackage['courses'][number];
type TMediaKind = 'video' | 'document' | 'image';
type TMediaRef = {
  url?: string;
  archivePath?: string;
  fileName?: string;
  kind: TMediaKind;
  sourceId?: string;
  sha256?: string;
};

/** Where a copied file now lives. Videos and documents are assets; images sit in the public media bucket. */
export type TResolvedMigrationMedia =
  | { kind: 'video' | 'document'; asset: TAsset; sourceIds: string[] }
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

/** Identity of a file: the same URL or upload path (and checksum, when given) is copied once per organization. */
export function migrationMediaKey(media: { url?: string; archivePath?: string; kind: string; sha256?: string }) {
  const location = media.url ?? (media.archivePath ? `archive:${media.archivePath}` : null);

  return location ? `${media.kind}|${location}|${media.sha256 ?? ''}` : null;
}

/**
 * Records the sha256 of every file the package takes from the upload, so a different file at the same path is copied
 * and counted as a change. A file that is missing or over its limit gets none; the run reports it.
 */
export async function addArchiveMediaChecksums(pkg: TMigrationConvertedPackage, archive: TMigrationArchive) {
  const checksums = new Map<string, string | undefined>();
  for (const media of pkg.courses.flatMap(copyableMedia)) {
    if (!media.archivePath || media.sha256) continue;

    const key = migrationMediaKey(media)!;
    if (!checksums.has(key)) checksums.set(key, await archiveChecksum(archive, media));
    media.sha256 = checksums.get(key);
  }
}

async function archiveChecksum(archive: TMigrationArchive, media: TMediaRef) {
  try {
    const file = await archive.extract(normalizeZipPath(media.archivePath!), maxBytesFor(media.kind));

    return await fileSha256(file.filePath).finally(file.dispose);
  } catch (error) {
    if (error instanceof PackageError) return undefined;
    throw error;
  }
}

/** Media the run copies: https files, except YouTube and Vimeo videos, which stay links, and files from the upload. */
function copyableMedia(course: TPackageCourse): TMediaRef[] {
  const refs: Array<TMediaRef | undefined> = [
    course.bannerImage,
    ...course.lessons.flatMap((lesson) => lesson.blocks.map((block) => ('media' in block ? block.media : undefined)))
  ];

  return refs.filter(
    (ref): ref is TMediaRef =>
      Boolean(ref?.archivePath) ||
      (Boolean(ref?.url) && !(ref!.kind === 'video' && migrationVideoType(ref!.url!) !== 'generic'))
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
function storageKeyFor(organizationId: string, sourceSystem: string, key: string, media: TMediaRef) {
  const digest = createHash('sha256').update(`${organizationId}\n${sourceSystem}\n${key}`).digest('hex').slice(0, 32);
  const last = fileNameOf(media);
  const name = last
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^[-.]+/, '')
    .slice(-80);

  return { digest, storageKey: `${organizationId}/migration-${digest}${name ? `-${name}` : ''}` };
}

function fileNameOf(media: TMediaRef) {
  if (media.fileName) return media.fileName;
  const path = media.url ? new URL(media.url).pathname : (media.archivePath ?? '');

  return path.split('/').filter(Boolean).pop() ?? '';
}

function megabytes(bytes: number) {
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}

/** Copies one file out of the upload; its type is proven from the bytes, like a downloaded file. */
async function readArchiveMedia(archive: TMigrationArchive, media: TMediaRef): Promise<TFetchedRemoteMedia> {
  const maxBytes = maxBytesFor(media.kind);
  let file: Awaited<ReturnType<TMigrationArchive['extract']>>;
  try {
    file = await archive.extract(normalizeZipPath(media.archivePath!), maxBytes);
  } catch (error) {
    if (!(error instanceof PackageError)) throw error;
    if (error.code === 'file_too_large')
      throw new RemoteMediaError('TOO_LARGE', `the file is larger than ${megabytes(maxBytes)}`);
    if (error.code === 'upload_missing') throw new RemoteMediaError('URL_NOT_ALLOWED', 'the file is not in the upload');
    throw new RemoteMediaError('URL_NOT_ALLOWED', 'the file could not be read from the upload');
  }

  try {
    const head = Buffer.alloc(MEDIA_SNIFF_BYTES);
    const handle = await open(file.filePath, 'r');
    const { bytesRead } = await handle.read(head, 0, MEDIA_SNIFF_BYTES, 0).finally(() => handle.close());
    const fileName =
      fileNameOf(media)
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^[-.]+/, '')
        .slice(-100) || media.kind;
    const mimeType = sniffMediaType(head.subarray(0, bytesRead), media.kind, { fileName });
    if (!mimeType) throw new RemoteMediaError('WRONG_TYPE', `the file is not a supported ${media.kind}`);

    const sha256 = await fileSha256(file.filePath);
    if (media.sha256 && media.sha256 !== sha256) {
      throw new RemoteMediaError('CHECKSUM_MISMATCH', 'the file does not match its sha256');
    }

    return { filePath: file.filePath, fileName, mimeType, byteSize: file.byteSize, sha256, dispose: file.dispose };
  } catch (error) {
    await file.dispose();
    throw error;
  }
}

async function download(input: { deps: TRemoteMediaDeps; deadline: number }, media: TMediaRef) {
  const remaining = input.deadline - Date.now();
  if (remaining <= 0) throw new RemoteMediaError('TIMEOUT', BUDGET_SPENT);

  return fetchRemoteMedia(
    media.url!,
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
}

async function copyOne(
  input: {
    organizationId: string;
    actorProfileId: string;
    sourceSystem: string;
    deps: TRemoteMediaDeps;
    deadline: number;
    archive?: TMigrationArchive;
  },
  refs: TMediaRef[],
  key: string
): Promise<TResolvedMigrationMedia> {
  const media = refs[0]!;
  const { digest, storageKey } = storageKeyFor(input.organizationId, input.sourceSystem, key, media);
  const named = [...new Set(refs.flatMap((ref) => (ref.sourceId ? [ref.sourceId] : [])))];
  const sourceIds = named.length > 0 ? named : [`${media.url ? 'url' : 'file'}:${digest}`];
  const mediaBase = getStorageConfig().mediaPublicBaseUrl?.replace(/\/$/, '');

  if (media.kind === 'image') {
    if (!mediaBase) throw new RemoteMediaError('URL_NOT_ALLOWED', 'image storage has no public address');
    if ((await headS3ObjectSize(bucketFor('image'), storageKey)) !== null) {
      return { kind: 'image', url: `${mediaBase}/${storageKey}` };
    }
  } else {
    const existing = await getMigrationAssetByStorageKey(input.organizationId, storageKey);
    if (existing?.status === 'active') return { kind: media.kind, asset: existing, sourceIds };
    if (existing) throw new RemoteMediaError('URL_NOT_ALLOWED', 'its copy was archived in ClassroomIO');
  }

  if (!media.url && !input.archive) throw new RemoteMediaError('URL_NOT_ALLOWED', 'the run has no uploaded file');
  const fetched = media.url ? await download(input, media) : await readArchiveMedia(input.archive!, media);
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

    return { kind: media.kind, asset, sourceIds };
  } finally {
    await fetched.dispose().catch((error) => console.error('Migration media temp file cleanup failed', { error }));
  }
}

function sourceOf(ref: TMediaRef) {
  return ref.url ? new URL(ref.url).hostname : 'the upload';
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
 * Copies a course's remote media and files from the upload into storage before its transaction opens, so no
 * download holds a transaction. A remote file that cannot be copied stays a link to the original URL and adds a
 * warning (Q1); the warning names only the host, never the full URL. A file from the upload has no link to fall
 * back to: its block fails, and a banner is left out with a warning.
 */
export async function copyMigrationCourseMedia(input: {
  organizationId: string;
  actorProfileId: string;
  sourceSystem: string;
  course: TPackageCourse;
  /** Epoch ms after which nothing more is downloaded; see MIGRATION_MEDIA_BUDGET_MS. */
  deadline?: number;
  deps?: TRemoteMediaDeps;
  /** The run's checked upload, for media with an archivePath. */
  archive?: TMigrationArchive;
}): Promise<{ media: TMigrationCourseMedia; warnings: string[] }> {
  const media: TMigrationCourseMedia = new Map();
  const deps = input.deps ?? defaultRemoteMediaDeps;
  const deadline = input.deadline ?? Date.now() + MIGRATION_MEDIA_BUDGET_MS;
  const unique = new Map<string, TMediaRef[]>();
  for (const ref of copyableMedia(input.course)) {
    const key = migrationMediaKey(ref)!;
    unique.set(key, [...(unique.get(key) ?? []), ref]);
  }

  const failures: Array<string | undefined> = [];
  await runLimited(
    [...unique].map(([key, refs], index) => ({ key, refs, ref: refs[0]!, index })),
    (item) => sourceOf(item.ref),
    MIGRATION_MEDIA_CONCURRENCY,
    async ({ key, refs, ref, index }) => {
      try {
        media.set(key, await copyOne({ ...input, deps, deadline }, refs, key));
      } catch (error) {
        const reason = error instanceof RemoteMediaError ? error.message : 'the file could not be stored';
        if (!(error instanceof RemoteMediaError))
          console.error('Migration media copy failed', { kind: ref.kind, error });
        const what = `${ref.kind === 'image' ? 'An' : 'A'} ${ref.kind} from ${sourceOf(ref)} was not copied (${reason})`;
        failures[index] = ref.url ? `${what}; it links to the original` : what;
      }
    }
  );

  return { media, warnings: failures.filter((warning): warning is string => Boolean(warning)) };
}

import type {
  TPublicApiAttachLessonBlock,
  TPublicApiCreateLessonBlock,
  TPublicApiDuplicateLessonBlock,
  TPublicApiLessonBlockLocaleParam,
  TPublicApiLessonBlockParam,
  TPublicApiLessonPlacementParam,
  TPublicApiMoveLessonPlacement,
  TPublicApiSetLessonBlockLocale,
  TPublicApiUpdateLessonBlock,
  TPublicApiUpdateLessonPlacement,
  TPublicApiCourseLessonParam
} from '@cio/utils/validation/public-api';
import {
  attachLessonBlock,
  createLessonBlock,
  duplicateLessonBlock,
  getLessonBlocks,
  moveLessonPlacement,
  removeLessonPlacement,
  updateLessonBlock,
  updateLessonBlockLocale,
  updateLessonPlacement
} from '@cio/core/services/block/block';
import { getAssetById, updateAsset } from '@cio/db/queries/assets';
import {
  createHtmlPage,
  discardHtmlPage,
  getHtmlPageReference,
  readHtmlPage,
  renameHtmlPage
} from '@cio/core/services/block/html-page';
import { toDocumentBlockData } from '@cio/core/services/block/document-block';
import { headDocumentObject } from '@cio/core/utils/s3';
import type { TBlockChangeAttribution } from '@cio/utils/constants/lesson-version';
import { getBlockAgentAuthoring, type TBlockCreate, type TBlockType } from '@cio/utils/validation/block';
import {
  PUBLIC_API_AUTHORED_BLOCK_TYPES,
  type TPublicApiAuthoredBlockType,
  type TPublicApiHtmlPage
} from '@cio/utils/validation/public-api';
import type { LessonBlock } from '@cio/core/services/block/block-view';
import { assertLessonHtmlPageAccess } from '@api/services/lesson/html-page';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertAutomationActor, assertCourseTeamAccess, assertLessonInCourse } from '../shared';
import { toHtmlBlockData } from './html-block-settings';
import { withBlockPlaybackUrls } from './playback';
import { resolveItemVideos, resolveLessonVideos } from './videos';

export function toPublicLessonBlock(block: LessonBlock) {
  const { key: _storageKey, ...data } = block.data as Record<string, unknown> & { key?: string };
  const content = block.type === 'note' ? { contents: block.contents } : data;

  return { ...block, data: content };
}

function assertSingleAnchor(anchor: { beforePlacementId?: string; afterPlacementId?: string }) {
  if (anchor.beforePlacementId && anchor.afterPlacementId) {
    throw new AppError(
      'Provide either beforePlacementId or afterPlacementId, not both',
      ErrorCodes.VALIDATION_ERROR,
      400
    );
  }
}

const HTML_PAGE_MIME_TYPE = 'text/html';

/**
 * A document block's data for an organization document asset. A document reserved through the upload
 * endpoint is activated here once its file is found in storage.
 * @throws AppError 404 when the asset is not a document of this organization, 409 when its file was never uploaded.
 */
async function resolveDocumentBlockData(orgId: string, assetId: string) {
  const asset = await getAssetById(assetId, orgId);
  if (!asset || asset.kind !== 'document' || asset.mimeType === HTML_PAGE_MIME_TYPE || asset.status === 'archived') {
    throw new AppError('Document not found', ErrorCodes.ASSET_NOT_FOUND, 404);
  }

  if (asset.status !== 'processing') return toDocumentBlockData(asset, 'document');

  const upload = asset.storageKey ? await headDocumentObject(asset.storageKey) : { exists: false, byteSize: 0 };
  if (!upload.exists || upload.byteSize === 0) {
    throw new AppError('The document file has not been uploaded yet', ErrorCodes.BLOCK_INVALID_DATA, 409);
  }

  const activated = await updateAsset(asset.id, orgId, { status: 'active', byteSize: upload.byteSize });

  return toDocumentBlockData(activated ?? asset, 'document');
}

/**
 * Runs a block write that uses a newly stored HTML page, and deletes the page when the write is rejected, such as on
 * a stale version, so failed requests do not pile up unused pages. Only an AppError counts as a rejection: those are
 * thrown before the write commits, while another error may come after it, when the block already uses the page.
 */
async function withHtmlPageCleanup<T>(orgId: string, assetId: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!(error instanceof AppError)) throw error;

    await discardHtmlPage(assetId, orgId).catch((cleanupError) => {
      console.error('Failed to discard an unused HTML page', { assetId, cleanupError });
    });

    throw error;
  }
}

async function storeHtmlBlockData(
  orgId: string,
  actorId: string,
  lessonId: string,
  request: TPublicApiHtmlPage,
  current?: Parameters<typeof toHtmlBlockData>[2]
) {
  if (request.assetId) {
    await assertLessonHtmlPageAccess(orgId, lessonId, request.assetId, actorId);

    const page = await getHtmlPageReference(request.assetId, orgId);
    if (!page) {
      throw new AppError('HTML page not found', ErrorCodes.HTML_PAGE_NOT_FOUND, 404);
    }

    return toHtmlBlockData(request.name ? { ...page, name: request.name } : page, request, current);
  }

  const page = await createHtmlPage({
    organizationId: orgId,
    profileId: actorId,
    name: request.name!,
    html: request.html!
  });

  return toHtmlBlockData(page, request, current);
}

async function renameReusedHtmlPage<T extends { data: unknown }>(
  orgId: string,
  request: TPublicApiHtmlPage | undefined,
  block: T
): Promise<T> {
  if (!request?.assetId || !request.name) return block;

  const page = await renameHtmlPage(request.assetId, orgId, request.name);
  if (!page) {
    throw new AppError('HTML page not found', ErrorCodes.HTML_PAGE_NOT_FOUND, 404);
  }

  return { ...block, data: { ...(block.data as Record<string, unknown>), name: page.name } };
}

type TAuthoredBlockInputs = Partial<Record<TPublicApiAuthoredBlockType, Record<string, unknown>>>;

function requireAuthoring(type: TBlockType) {
  const authoring = getBlockAgentAuthoring(type);
  if (!authoring) {
    throw new AppError(`A ${type} block's content cannot be set with data`, ErrorCodes.BLOCK_INVALID_DATA, 400);
  }

  return authoring;
}

async function findLessonBlock(lessonId: string, blockId: string) {
  const block = (await getLessonBlocks(lessonId)).find((candidate) => candidate.id === blockId);
  if (!block) {
    throw new AppError('Block not found in this lesson', ErrorCodes.BLOCK_NOT_FOUND, 404);
  }

  return block;
}

function assertBlockType(block: LessonBlock, type: TBlockType) {
  if (block.type !== type) {
    throw new AppError(`Block ${block.id} is a ${block.type} block, not ${type}`, ErrorCodes.BLOCK_INVALID_DATA, 400);
  }
}

async function authorize(orgId: string, actorId: string | null, params: TPublicApiCourseLessonParam) {
  assertAutomationActor(actorId);
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await assertLessonInCourse(params.courseId, params.lessonId);

  return actorId;
}

export async function listPublicApiLessonBlocksService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseLessonParam
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await assertLessonInCourse(params.courseId, params.lessonId);

  const blocks = await Promise.all((await getLessonBlocks(params.lessonId)).map(withBlockPlaybackUrls));

  return blocks.map(toPublicLessonBlock);
}

export async function createPublicApiLessonBlockService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseLessonParam,
  payload: TPublicApiCreateLessonBlock,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await authorize(orgId, actorId, params);
  assertSingleAnchor(payload);

  const anchor = { beforePlacementId: payload.beforePlacementId, afterPlacementId: payload.afterPlacementId };
  const options = { actorProfileId: actor, ...attribution };

  if (payload.type === 'note') {
    const block = await createLessonBlock(
      params.lessonId,
      { type: 'note', data: {}, content: payload.content, locale: payload.locale, ...anchor },
      options
    );

    return toPublicLessonBlock(block);
  }

  if (payload.type === 'slides') {
    const block = await createLessonBlock(
      params.lessonId,
      { type: 'slides', data: payload.slides, ...anchor },
      options
    );

    return toPublicLessonBlock(block);
  }

  if (payload.type === 'image') {
    const block = await createLessonBlock(params.lessonId, { type: 'image', data: payload.image, ...anchor }, options);

    return toPublicLessonBlock(block);
  }

  if (payload.type === 'document') {
    const data = await resolveDocumentBlockData(orgId, payload.document.assetId);
    const block = await createLessonBlock(params.lessonId, { type: 'document', data, ...anchor }, options);

    return toPublicLessonBlock(block);
  }

  if (payload.type === 'html') {
    const data = await storeHtmlBlockData(orgId, actor, params.lessonId, payload.html);
    const write = () => createLessonBlock(params.lessonId, { type: 'html', data, ...anchor }, options);
    const written = payload.html.assetId ? await write() : await withHtmlPageCleanup(orgId, data.assetId, write);
    const block = await renameReusedHtmlPage(orgId, payload.html, written);

    return toPublicLessonBlock(block);
  }

  if (payload.type !== 'video') {
    const input = (payload as TAuthoredBlockInputs)[payload.type]!;
    const resolvedInput = await resolveItemVideos(orgId, actor, payload.type, input);
    const data = requireAuthoring(payload.type).fromInput(resolvedInput, null);
    const blockInput = { type: payload.type, data, ...anchor } as TBlockCreate;
    const block = await createLessonBlock(params.lessonId, blockInput, options);

    return toPublicLessonBlock(block);
  }

  const [video] = await resolveLessonVideos(orgId, actor, [payload.video]);
  const block = await createLessonBlock(
    params.lessonId,
    {
      type: 'video',
      data: video,
      required: payload.required,
      watchThreshold: payload.watchThreshold,
      ...anchor
    },
    options
  );

  return toPublicLessonBlock(block);
}

export async function attachPublicApiLessonBlockService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseLessonParam,
  payload: TPublicApiAttachLessonBlock,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await authorize(orgId, actorId, params);
  assertSingleAnchor(payload);

  return toPublicLessonBlock(
    await attachLessonBlock(params.lessonId, payload, { actorProfileId: actor, ...attribution })
  );
}

export async function updatePublicApiLessonBlockService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonBlockParam,
  payload: TPublicApiUpdateLessonBlock,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await authorize(orgId, actorId, params);
  const sourceKeys = ['video', 'slides', 'image', 'document', 'html', ...PUBLIC_API_AUTHORED_BLOCK_TYPES] as const;
  if (sourceKeys.filter((key) => payload[key] !== undefined).length !== 1) {
    throw new AppError(`Provide exactly one of ${sourceKeys.join(', ')}`, ErrorCodes.VALIDATION_ERROR, 400);
  }

  const data = (await resolveUpdatedBlockData(orgId, actor, params, payload)) as Record<string, unknown>;
  const write = () =>
    updateLessonBlock(
      params.lessonId,
      params.blockId,
      { data, expectedVersion: payload.expectedVersion },
      { actorProfileId: actor, ...attribution }
    );
  const isNewHtmlPage = payload.html !== undefined && !payload.html.assetId;
  const written = isNewHtmlPage ? await withHtmlPageCleanup(orgId, data.assetId as string, write) : await write();
  const block = await renameReusedHtmlPage(orgId, payload.html, written);

  return toPublicLessonBlock(block);
}

async function resolveUpdatedBlockData(
  orgId: string,
  actor: string,
  params: TPublicApiLessonBlockParam,
  payload: TPublicApiUpdateLessonBlock
): Promise<unknown> {
  const target = await findLessonBlock(params.lessonId, params.blockId);

  if (payload.slides) {
    assertBlockType(target, 'slides');

    return payload.slides;
  }

  if (payload.image) {
    assertBlockType(target, 'image');

    return payload.image;
  }

  if (payload.video) {
    assertBlockType(target, 'video');
    const [video] = await resolveLessonVideos(orgId, actor, [payload.video]);

    return video;
  }

  if (payload.document) {
    assertBlockType(target, 'document');

    return resolveDocumentBlockData(orgId, payload.document.assetId);
  }

  if (payload.html) {
    assertBlockType(target, 'html');
    return storeHtmlBlockData(orgId, actor, params.lessonId, payload.html, target.data);
  }

  const authoredType = PUBLIC_API_AUTHORED_BLOCK_TYPES.find((type) => payload[type] !== undefined)!;
  assertBlockType(target, authoredType);
  const input = (payload as TAuthoredBlockInputs)[authoredType]!;

  const resolvedInput = await resolveItemVideos(orgId, actor, authoredType, input);

  return requireAuthoring(authoredType).fromInput(resolvedInput, target.data);
}

/**
 * The source of an HTML block's page, for a caller that wants to read or rewrite it.
 */
export async function getPublicApiLessonHtmlPageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonBlockParam
) {
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await assertLessonInCourse(params.courseId, params.lessonId);

  const block = await findLessonBlock(params.lessonId, params.blockId);
  assertBlockType(block, 'html');

  const assetId = typeof block.data.assetId === 'string' ? block.data.assetId : '';
  const html = assetId ? await readHtmlPage(assetId, orgId) : null;
  if (html === null) {
    throw new AppError('HTML page not found', ErrorCodes.HTML_PAGE_NOT_FOUND, 404);
  }

  return { name: typeof block.data.name === 'string' ? block.data.name : '', html };
}

export async function setPublicApiLessonBlockLocaleService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonBlockLocaleParam,
  payload: TPublicApiSetLessonBlockLocale,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await authorize(orgId, actorId, params);
  const block = await updateLessonBlockLocale(params.lessonId, params.blockId, params.locale, payload, {
    actorProfileId: actor,
    ...attribution
  });

  return toPublicLessonBlock(block);
}

export async function updatePublicApiLessonPlacementService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonPlacementParam,
  payload: TPublicApiUpdateLessonPlacement,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await authorize(orgId, actorId, params);

  return toPublicLessonBlock(
    await updateLessonPlacement(params.lessonId, params.placementId, payload, { actorProfileId: actor, ...attribution })
  );
}

export async function movePublicApiLessonPlacementService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonPlacementParam,
  payload: TPublicApiMoveLessonPlacement,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await authorize(orgId, actorId, params);
  assertSingleAnchor(payload);
  if (!payload.beforePlacementId && !payload.afterPlacementId) {
    throw new AppError('Provide beforePlacementId or afterPlacementId', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return toPublicLessonBlock(
    await moveLessonPlacement(params.lessonId, params.placementId, payload, { actorProfileId: actor, ...attribution })
  );
}

export async function removePublicApiLessonPlacementService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonPlacementParam,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await authorize(orgId, actorId, params);

  return removeLessonPlacement(params.lessonId, params.placementId, { actorProfileId: actor, ...attribution });
}

export async function duplicatePublicApiLessonBlockService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonBlockParam,
  payload: TPublicApiDuplicateLessonBlock,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await authorize(orgId, actorId, params);

  return toPublicLessonBlock(
    await duplicateLessonBlock(params.lessonId, params.blockId, payload, { actorProfileId: actor, ...attribution })
  );
}

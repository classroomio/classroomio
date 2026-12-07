import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';

import {
  attachLessonBlock,
  createLessonBlock,
  getLessonBlocks,
  listBlockLibrary,
  moveLessonPlacement,
  removeLessonPlacement,
  updateLessonBlock,
  updateLessonBlockLocale
} from '@cio/core/services/block/block';
import { applyLegacyLessonContent, blocksToLegacyContent } from '@cio/core/services/block/legacy-content';
import {
  getCourseImportStructureService,
  publishCourseImportDraftToExistingCourseService
} from '@cio/core/services/course-import/course-import';
import { discardBuiltCourse, publishImportDraft } from '@cio/core/services/course-builder/publish';
import { createCourseImportDraft } from '@cio/db/queries/course-import';
import { restoreLessonToEntry, undoLessonChangeSet } from '@cio/core/services/block/lesson-structure';
import { getLessonHistoryService } from '@cio/core/services/lesson/lesson';
import { upsertLessonLanguageService } from '@cio/core/services/lesson-language';
import { ErrorCodes } from '@cio/utils/errors';
import type { TCourseImportDraftPayloadWithBlocks } from '@cio/utils/validation';

const storage = vi.hoisted(() => ({
  uploaded: [] as string[],
  deleted: [] as string[],
  inFlight: 0,
  peak: 0,
  failUpload: 0
}));
const blockWrites = vi.hoisted(() => ({ failHtml: false, failAfterHtml: false }));

vi.mock('@cio/core/utils/s3', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cio/core/utils/s3')>()),
  uploadToS3: vi.fn(async (params: { Key?: string }) => {
    storage.inFlight += 1;
    storage.peak = Math.max(storage.peak, storage.inFlight);
    await new Promise((resolve) => setTimeout(resolve, 20));
    storage.inFlight -= 1;
    if (storage.failUpload && storage.uploaded.length + 1 === storage.failUpload) {
      storage.failUpload = 0;
      return { success: false };
    }
    storage.uploaded.push(params.Key!);
    return { success: true };
  }),
  deleteFromS3: vi.fn(async (params: { Key?: string }) => {
    storage.deleted.push(params.Key!);
    return { success: true };
  })
}));

vi.mock('@cio/core/services/block/block', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/core/services/block/block')>();

  return {
    ...actual,
    createLessonBlock: vi.fn(async (...args: Parameters<typeof actual.createLessonBlock>) => {
      if (blockWrites.failHtml && args[1].type === 'html') throw new Error('html block write failed');
      const created = await actual.createLessonBlock(...args);
      if (blockWrites.failAfterHtml && args[1].type === 'html')
        throw new Error('failed after the html block was written');

      return created;
    })
  };
});

vi.mock('@cio/core/config/storage', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/core/config/storage')>();
  const { S3Client } = await import('@aws-sdk/client-s3');
  const client = new S3Client({
    region: 'us-east-1',
    endpoint: 'http://localhost:9000',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    forcePathStyle: true
  });

  return {
    ...original,
    getS3Client: () => client,
    getPresignS3Client: () => client,
    getStorageConfig: () => ({
      endpoint: 'http://localhost:9000',
      region: 'us-east-1',
      accessKeyId: 'test',
      secretAccessKey: 'test',
      forcePathStyle: true,
      bucketVideos: 'videos',
      bucketDocuments: 'documents',
      bucketMedia: 'media',
      bucketScorm: 'scorm',
      mediaPublicBaseUrl: null,
      presignUploadExpiresSeconds: 3600,
      presignDownloadExpiresSeconds: 3600
    })
  };
});

const hasDatabase = Boolean(
  process.env.DATABASE_URL || process.env.PRIVATE_DATABASE_URL || process.env.PGBOUNCER_DATABASE_URL
);

const youtube = (link: string) => ({ type: 'youtube' as const, link });

describe.skipIf(!hasDatabase)('lesson structure history', () => {
  const ids = { org: '', group: '', course: '', lessons: [] as string[] };
  const built = { author: '', courses: [] as string[] };

  async function createLesson(title: string): Promise<string> {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ courseId: ids.course, title, slug: `${title}-${Date.now()}`, order: ids.lessons.length + 1 })
      .returning();
    ids.lessons.push(lesson.id);

    return lesson.id;
  }

  async function writeText(
    lessonId: string,
    blockId: string,
    content: string,
    actor: Parameters<typeof updateLessonBlockLocale>[4] = {}
  ) {
    const block = (await getLessonBlocks(lessonId)).find((candidate) => candidate.id === blockId);
    if (!block) throw new Error(`Block ${blockId} is not in lesson ${lessonId}`);

    return updateLessonBlockLocale(
      lessonId,
      blockId,
      'en',
      { content, expectedVersion: block.version, versionIntent: 'manual' },
      actor
    );
  }

  async function contentsOf(lessonId: string): Promise<string[]> {
    return (await getLessonBlocks(lessonId)).map((block) => block.contents.en ?? '');
  }

  async function historyOf(lessonId: string) {
    return (await getLessonHistoryService(lessonId, 'en', 50)).items;
  }

  function assistant(changeSetId: string) {
    return { actorProfileId: null, source: 'assistant' as const, changeSetId };
  }

  beforeAll(async () => {
    const { db } = await import('@db/drizzle');
    const { createOrganization } = await import('@db/queries/organization');
    const schema = await import('@db/schema');

    const organization = await createOrganization({ name: `structure-${Date.now()}` }, db);
    const [group] = await db
      .insert(schema.group)
      .values({ name: 'Structure', organizationId: organization.id })
      .returning();
    const [course] = await db
      .insert(schema.course)
      .values({
        title: 'Structure',
        description: 'Lesson structure tests',
        groupId: group.id,
        slug: `structure-${organization.id}`
      })
      .returning();

    Object.assign(ids, { org: organization.id, group: group.id, course: course.id });
  });

  afterAll(async () => {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    if (built.courses.length > 0) {
      const courses = await db.select().from(schema.course).where(inArray(schema.course.id, built.courses));
      const groupIds = courses.flatMap((course) => (course.groupId ? [course.groupId] : []));
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, built.courses));
      await db.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, built.courses));
      await db.delete(schema.course).where(inArray(schema.course.id, built.courses));
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (built.author) {
      await db.delete(schema.courseImportDraft).where(eq(schema.courseImportDraft.createdByProfileId, built.author));
      await db.delete(schema.profile).where(eq(schema.profile.id, built.author));
      await db.delete(schema.user).where(eq(schema.user.id, built.author));
    }
    if (ids.lessons.length > 0) {
      await db.delete(schema.lesson).where(inArray(schema.lesson.id, ids.lessons));
    }
    await db.delete(schema.course).where(eq(schema.course.id, ids.course));
    await db.delete(schema.group).where(eq(schema.group.id, ids.group));
    await db.delete(schema.organization).where(eq(schema.organization.id, ids.org));
  });

  it('soft-deletes a removed block for the retention window and keeps its history', async () => {
    const lessonId = await createLesson('soft-delete');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>note</p>' });

    const removed = await removeLessonPlacement(lessonId, note.placementId);

    expect(removed.blockDeleted).toBe(true);
    const library = await listBlockLibrary(ids.org, { page: 1, limit: 50 });
    expect(library.items.find((item) => item.id === note.id)).toBeUndefined();

    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const [blockRow] = await db.select().from(schema.block).where(eq(schema.block.id, note.id));
    expect(blockRow?.deletedAt).not.toBeNull();
  });

  it('restores a removed block with its text and removes blocks added later', async () => {
    const lessonId = await createLesson('restore-structure');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>old</p>' });
    const video = await createLessonBlock(lessonId, { type: 'video', data: youtube('https://youtu.be/restore') });
    const restorePoint = (await historyOf(lessonId)).find((item) =>
      item.changes.some((change) => change.kind === 'added' && change.blockId === video.id)
    );
    if (!restorePoint) throw new Error('No revision recorded for the video');

    await removeLessonPlacement(lessonId, note.placementId);
    const laterNote = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>new</p>' });

    const restored = await restoreLessonToEntry(
      lessonId,
      { entryType: 'structure', entryId: restorePoint.id },
      { authorId: null }
    );

    expect(restored).toMatchObject({ placementsAdded: 1, placementsRemoved: 1, blocksReattached: 1 });
    const blockIds = (await getLessonBlocks(lessonId)).map((block) => block.id);
    expect(blockIds).toEqual([note.id, video.id]);
    expect(blockIds).not.toContain(laterNote.id);
    expect(await contentsOf(lessonId)).toEqual(['<p>old</p>', '']);
  });

  it('restores the whole lesson to the moment of a text entry', async () => {
    const lessonId = await createLesson('restore-text-entry');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>v1</p>' });
    await writeText(lessonId, note.id, '<p>v2</p>');
    const v2Entry = (await historyOf(lessonId)).find((item) => item.newContent === '<p>v2</p>');
    await writeText(lessonId, note.id, '<p>v3</p>');
    await createLessonBlock(lessonId, { type: 'video', data: youtube('https://youtu.be/later') });

    await restoreLessonToEntry(lessonId, { entryType: 'text', entryId: v2Entry!.id }, { authorId: null });

    expect(await contentsOf(lessonId)).toEqual(['<p>v2</p>']);
  });

  it('keeps current text when no saved version is old enough instead of blanking it', async () => {
    const lessonId = await createLesson('restore-pruned');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>kept</p>' });
    const video = await createLessonBlock(lessonId, { type: 'video', data: youtube('https://youtu.be/pruned') });
    const restorePoint = (await historyOf(lessonId)).find((item) =>
      item.changes.some((change) => change.kind === 'added' && change.blockId === video.id)
    );
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const locales = await db.select().from(schema.blockLocale).where(eq(schema.blockLocale.blockId, note.id));
    await db.delete(schema.blockLocaleHistory).where(eq(schema.blockLocaleHistory.blockLocaleId, locales[0].id));

    await restoreLessonToEntry(lessonId, { entryType: 'structure', entryId: restorePoint!.id }, { authorId: null });

    expect(await contentsOf(lessonId)).toEqual(['<p>kept</p>', '']);
  });

  it('gives the lesson its own copy when another lesson now uses the block', async () => {
    const lessonId = await createLesson('restore-copy');
    const shared = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>shared</p>' });
    const restorePoint = (await historyOf(lessonId)).find((item) =>
      item.changes.some((change) => change.kind === 'added' && change.blockId === shared.id)
    );
    await writeText(lessonId, shared.id, '<p>edited later</p>');
    const otherLesson = await createLesson('restore-copy-sibling');
    await attachLessonBlock(otherLesson, { blockId: shared.id });

    const restored = await restoreLessonToEntry(
      lessonId,
      { entryType: 'structure', entryId: restorePoint!.id },
      { authorId: null }
    );

    expect(restored.blocksCopied).toBe(1);
    expect(await contentsOf(lessonId)).toEqual(['<p>shared</p>']);
    expect(await contentsOf(otherLesson)).toEqual(['<p>edited later</p>']);
  });

  it('copies a shared media block instead of changing its settings in other lessons', async () => {
    const lessonId = await createLesson('restore-media-copy');
    const image = await createLessonBlock(lessonId, {
      type: 'image',
      data: { url: 'https://example.com/a.png', alt: 'Before' }
    });
    const otherLesson = await createLesson('restore-media-sibling');
    const attached = await attachLessonBlock(otherLesson, { blockId: image.id });
    const restorePoint = (await historyOf(lessonId)).find((item) =>
      item.changes.some((change) => change.kind === 'added' && change.blockId === image.id)
    );
    await updateLessonBlock(lessonId, image.id, {
      data: { url: 'https://example.com/a.png', alt: 'After' },
      expectedVersion: attached.version
    });

    await restoreLessonToEntry(lessonId, { entryType: 'structure', entryId: restorePoint!.id }, { authorId: null });

    const [restoredImage] = await getLessonBlocks(lessonId);
    const [siblingImage] = await getLessonBlocks(otherLesson);
    expect(restoredImage.data).toMatchObject({ alt: 'Before' });
    expect(restoredImage.id).not.toBe(image.id);
    expect(siblingImage).toMatchObject({ id: image.id, data: { alt: 'After' } });
  });

  it('restores block positions that later moves swapped', async () => {
    const lessonId = await createLesson('restore-swap');
    const first = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>one</p>' });
    const second = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>two</p>' });
    const restorePoint = (await historyOf(lessonId)).find((item) =>
      item.changes.some((change) => change.kind === 'added' && change.blockId === second.id)
    );
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const [firstPlacement, secondPlacement] = [first, second].map((block) => block.placementId);
    await db.transaction(async (tx) => {
      await tx
        .update(schema.blockPlacement)
        .set({ position: 'swap' })
        .where(eq(schema.blockPlacement.id, firstPlacement));
      await tx
        .update(schema.blockPlacement)
        .set({ position: first.position })
        .where(eq(schema.blockPlacement.id, secondPlacement));
      await tx
        .update(schema.blockPlacement)
        .set({ position: second.position })
        .where(eq(schema.blockPlacement.id, firstPlacement));
    });

    await restoreLessonToEntry(lessonId, { entryType: 'structure', entryId: restorePoint!.id }, { authorId: null });

    expect(await contentsOf(lessonId)).toEqual(['<p>one</p>', '<p>two</p>']);
  });

  it('undoes a text-only assistant edit', async () => {
    const lessonId = await createLesson('undo-text');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>Original</p>' });
    const changeSetId = crypto.randomUUID();
    await writeText(lessonId, note.id, '<p>AI rewrite</p>', assistant(changeSetId));

    const undone = await undoLessonChangeSet({ lessonId, changeSetId, authorId: null });

    expect(undone.textBlocksChanged).toBe(1);
    expect(await contentsOf(lessonId)).toEqual(['<p>Original</p>']);
  });

  it('undoes an assistant change without touching later edits to other blocks', async () => {
    const lessonId = await createLesson('undo-keeps-others');
    const teacherNote = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>Teacher v1</p>' });
    const changeSetId = crypto.randomUUID();
    await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>AI note</p>' }, assistant(changeSetId));
    await writeText(lessonId, teacherNote.id, '<p>Teacher v2</p>');

    await undoLessonChangeSet({ lessonId, changeSetId, authorId: null });

    expect(await contentsOf(lessonId)).toEqual(['<p>Teacher v2</p>']);
  });

  it('refuses to undo when a later edit changed the same block', async () => {
    const lessonId = await createLesson('undo-conflict');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>Original</p>' });
    const changeSetId = crypto.randomUUID();
    await writeText(lessonId, note.id, '<p>AI rewrite</p>', assistant(changeSetId));
    await writeText(lessonId, note.id, '<p>Teacher fix</p>');

    await expect(undoLessonChangeSet({ lessonId, changeSetId, authorId: null })).rejects.toMatchObject({
      code: ErrorCodes.CONFLICT
    });
    expect(await contentsOf(lessonId)).toEqual(['<p>Teacher fix</p>']);
  });

  it('undoes a batch of structure and text, then refuses to undo it twice', async () => {
    const lessonId = await createLesson('undo-batch');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>before</p>' });
    const changeSetId = crypto.randomUUID();
    await createLessonBlock(
      lessonId,
      { type: 'video', data: youtube('https://youtu.be/undo') },
      assistant(changeSetId)
    );
    await writeText(lessonId, note.id, '<p>after rewrite</p>', assistant(changeSetId));

    const undone = await undoLessonChangeSet({ lessonId, changeSetId, authorId: null });

    expect(undone.placementsRemoved).toBe(1);
    expect(await contentsOf(lessonId)).toEqual(['<p>before</p>']);
    await expect(undoLessonChangeSet({ lessonId, changeSetId, authorId: null })).rejects.toMatchObject({
      code: ErrorCodes.CONFLICT
    });
  });

  it('can undo the first change ever made to a lesson', async () => {
    const lessonId = await createLesson('undo-first');
    const changeSetId = crypto.randomUUID();
    await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>AI first</p>' }, assistant(changeSetId));

    await undoLessonChangeSet({ lessonId, changeSetId, authorId: null });

    expect(await getLessonBlocks(lessonId)).toEqual([]);
  });

  it('records media setting changes so they show in history and can be undone', async () => {
    const lessonId = await createLesson('undo-media');
    const image = await createLessonBlock(lessonId, {
      type: 'image',
      data: { url: 'https://example.com/b.png', alt: 'Original alt' }
    });
    const changeSetId = crypto.randomUUID();
    await updateLessonBlock(
      lessonId,
      image.id,
      { data: { url: 'https://example.com/b.png', alt: 'AI alt' }, expectedVersion: image.version },
      assistant(changeSetId)
    );

    const edited = (await historyOf(lessonId)).find((item) => item.changeSetId === changeSetId);
    expect(edited?.changes).toEqual([expect.objectContaining({ kind: 'edited', blockId: image.id })]);

    await undoLessonChangeSet({ lessonId, changeSetId, authorId: null });

    expect((await getLessonBlocks(lessonId))[0].data).toMatchObject({ alt: 'Original alt' });
  });

  it('keeps the history of a removed text block and returns one entry shape', async () => {
    const lessonId = await createLesson('history-removed');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>gone</p>' });
    await removeLessonPlacement(lessonId, note.placementId);

    const history = await historyOf(lessonId);
    const textEntry = history.find((item) => item.entryType === 'text' && item.blockId === note.id);
    const structureEntry = history.find((item) => item.entryType === 'structure');

    expect(textEntry).toMatchObject({ blockRemoved: true, blockNumber: null, newContent: '<p>gone</p>' });
    expect(Object.keys(textEntry!).sort()).toEqual(Object.keys(structureEntry!).sort());
  });

  it('records the lesson order for moves on the structure timeline', async () => {
    const lessonId = await createLesson('move-order');
    const first = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>one</p>' });
    const second = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>two</p>' });

    await moveLessonPlacement(
      lessonId,
      first.placementId,
      { afterPlacementId: second.placementId },
      assistant(crypto.randomUUID())
    );

    expect(await contentsOf(lessonId)).toEqual(['<p>two</p>', '<p>one</p>']);
    const moveEntry = (await historyOf(lessonId)).find((item) =>
      item.changes.some((change) => change.kind === 'moved')
    );
    expect(moveEntry?.changes).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'moved', blockId: first.id })])
    );
  });

  it('restores the starting point to the layout before the first recorded change', async () => {
    const lessonId = await createLesson('restore-baseline');
    await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>first</p>' });
    const startingPoint = (await historyOf(lessonId)).find(
      (item) => item.entryType === 'structure' && item.changes.length === 0
    );
    if (!startingPoint) throw new Error('No starting point recorded');

    await restoreLessonToEntry(lessonId, { entryType: 'structure', entryId: startingPoint.id }, { authorId: null });

    expect(await getLessonBlocks(lessonId)).toEqual([]);
  });

  it('records lesson settings changes to video blocks so a restore does not silently revert them', async () => {
    const lessonId = await createLesson('legacy-settings');
    const video = { type: 'youtube' as const, link: 'https://youtu.be/legacy' };
    await applyLegacyLessonContent(lessonId, { videos: [{ ...video, watchEnforced: false }] });
    await applyLegacyLessonContent(lessonId, { videos: [{ ...video, watchEnforced: true }] });

    const history = await historyOf(lessonId);
    const enforced = history.find((item) =>
      item.changes.some((change) => change.kind === 'edited' && change.required === true)
    );
    expect(enforced).toBeTruthy();

    await restoreLessonToEntry(lessonId, { entryType: 'structure', entryId: enforced!.id }, { authorId: null });

    expect((await getLessonBlocks(lessonId))[0]).toMatchObject({ type: 'video', required: true });
  });

  it('restores the starting point with the text from before the first recorded change', async () => {
    const lessonId = await createLesson('restore-baseline-text');
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>draft</p>' });
    await writeText(lessonId, note.id, '<p>before</p>');
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    await db.delete(schema.lessonRevision).where(eq(schema.lessonRevision.lessonId, lessonId));

    await applyLegacyLessonContent(lessonId, {
      note: '<p>after</p>',
      videos: [{ type: 'youtube', link: 'https://youtu.be/baseline-text' }]
    });
    const startingPoint = (await historyOf(lessonId)).find(
      (item) => item.entryType === 'structure' && item.changes.length === 0
    );

    await restoreLessonToEntry(lessonId, { entryType: 'structure', entryId: startingPoint!.id }, { authorId: null });

    expect(await contentsOf(lessonId)).toEqual(['<p>before</p>']);
  });

  it('records the note block a translation write creates', async () => {
    const lessonId = await createLesson('translation-creates-note');

    await upsertLessonLanguageService(lessonId, { locale: 'fr', content: '<p>Bonjour</p>' });

    const [note] = await getLessonBlocks(lessonId);
    const added = (await historyOf(lessonId)).find((item) =>
      item.changes.some((change) => change.kind === 'added' && change.blockId === note.id)
    );
    expect(added).toBeTruthy();
  });
  async function createTextImageTextLesson(title: string) {
    const lessonId = await createLesson(title);
    const before = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>Before the image.</p>' });
    await createLessonBlock(lessonId, {
      type: 'image',
      data: { url: 'https://cdn.acme.com/chart.png', alt: 'A chart', fit: 'contain' }
    });
    const after = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>After the image.</p>' });

    return { lessonId, before, after };
  }

  it('reads the text of every note block, in order, as the legacy note and in the course structure snapshot', async () => {
    const { lessonId } = await createTextImageTextLesson('text-image-text');

    const { note } = blocksToLegacyContent(await getLessonBlocks(lessonId));
    expect(note).toBe('<p>Before the image.</p>\n<p>After the image.</p>');

    const { draft } = await getCourseImportStructureService(ids.org, ids.course);
    const snapshotText = draft.lessonLanguages.find((language) => language.lessonExternalId === lessonId);
    expect(snapshotText?.content).toBe('<p>Before the image.</p>\n<p>After the image.</p>');
  });

  it('publishes the structure snapshot back onto its course without duplicating text', async () => {
    const { lessonId } = await createTextImageTextLesson('structure-round-trip');
    const blocks = await getLessonBlocks(lessonId);
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const email = `structure-round-trip-${Date.now()}@structure.test`;
    let userId: string | null = null;
    let draftId: string | null = null;

    try {
      const [user] = await db.insert(schema.user).values({ name: 'Author', email, emailVerified: true }).returning();
      userId = user.id;
      await db.insert(schema.profile).values({ id: user.id, email, fullname: 'Author', username: `author-${user.id}` });

      const { draft } = await getCourseImportStructureService(ids.org, ids.course);
      const saved = await createCourseImportDraft({
        organizationId: ids.org,
        createdByProfileId: user.id,
        sourceType: 'course',
        status: 'DRAFT',
        title: draft.course.title,
        locale: draft.course.locale,
        summary: {},
        draft,
        warnings: draft.warnings,
        sourceArtifacts: []
      });
      draftId = saved.id;

      await publishCourseImportDraftToExistingCourseService(ids.org, saved.id, {
        courseId: ids.course,
        syncMode: 'merge'
      });

      expect(await getLessonBlocks(lessonId)).toEqual(blocks);
    } finally {
      if (draftId) await db.delete(schema.courseImportDraft).where(eq(schema.courseImportDraft.id, draftId));
      if (userId) {
        await db.delete(schema.profile).where(eq(schema.profile.id, userId));
        await db.delete(schema.user).where(eq(schema.user.id, userId));
      }
    }
  });

  async function publishWithPages(fail: () => void) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const email = `structure-html-page-${Date.now()}@structure.test`;
    const [user] = await db.insert(schema.user).values({ name: 'Author', email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, email, fullname: 'Author', username: `author-${user.id}` });

    const { draft } = await getCourseImportStructureService(ids.org, ids.course);
    const page = { name: 'practice.html', html: '<!doctype html><p>Practice</p>', height: 600 };
    const saved = await createCourseImportDraft({
      organizationId: ids.org,
      createdByProfileId: user.id,
      sourceType: 'website',
      status: 'DRAFT',
      title: draft.course.title,
      locale: draft.course.locale,
      summary: {},
      draft: {
        ...draft,
        lessons: [
          ...draft.lessons,
          {
            externalId: 'practice',
            title: 'Practice',
            order: draft.lessons.length + 1,
            blocks: [
              { type: 'html', page },
              { type: 'html', page: { ...page, name: 'recap.html' } }
            ]
          },
          {
            externalId: 'reference',
            title: 'Reference',
            order: draft.lessons.length + 2,
            blocks: [{ type: 'html', page: { ...page, name: 'reference.html' } }]
          }
        ]
      },
      warnings: draft.warnings,
      sourceArtifacts: []
    });
    storage.uploaded = [];
    storage.deleted = [];
    storage.peak = 0;
    fail();

    try {
      const publish = publishCourseImportDraftToExistingCourseService(ids.org, saved.id, {
        courseId: ids.course,
        syncMode: 'merge'
      });
      const error = await publish.then(
        () => null,
        (reason: unknown) => reason
      );
      const pages = await db.select().from(schema.asset).where(eq(schema.asset.organizationId, ids.org));

      return { error, pages: pages.filter((asset) => storage.uploaded.includes(asset.storageKey ?? '')) };
    } finally {
      blockWrites.failHtml = false;
      storage.failUpload = 0;
      const lessons = await db.select().from(schema.lesson).where(eq(schema.lesson.courseId, ids.course));
      ids.lessons.push(...lessons.map((lesson) => lesson.id).filter((id) => !ids.lessons.includes(id)));
      await db.delete(schema.courseImportDraft).where(eq(schema.courseImportDraft.id, saved.id));
      await db.delete(schema.profile).where(eq(schema.profile.id, user.id));
      await db.delete(schema.user).where(eq(schema.user.id, user.id));
    }
  }

  it('stores the HTML pages of a publish a few at a time, and deletes them all when a block cannot be written', async () => {
    const { error, pages } = await publishWithPages(() => {
      blockWrites.failHtml = true;
    });

    expect(String(error)).toContain('html block write failed');
    expect(storage.uploaded).toHaveLength(3);
    expect(storage.peak).toBeGreaterThan(1);
    expect([...storage.deleted].sort()).toEqual([...storage.uploaded].sort());
    expect(pages).toEqual([]);
  });

  it('deletes the HTML pages a publish stored when another cannot be stored, before writing any block', async () => {
    const { error, pages } = await publishWithPages(() => {
      storage.failUpload = 2;
    });

    expect(String(error)).toContain('Failed to store the HTML page');
    expect(storage.uploaded).toHaveLength(2);
    expect([...storage.deleted].sort()).toEqual([...storage.uploaded].sort());
    expect(pages).toEqual([]);
  });

  async function publishBuiltPages(pages: string[], existingCourseId?: string): Promise<string> {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    if (!built.author) {
      const email = `structure-built-${Date.now()}@structure.test`;
      const [user] = await db.insert(schema.user).values({ name: 'Builder', email, emailVerified: true }).returning();
      await db
        .insert(schema.profile)
        .values({ id: user.id, email, fullname: 'Builder', username: `builder-${user.id}` });
      built.author = user.id;
    }

    const lessons = pages.map((name, index) => ({ externalId: `s1l${index + 1}`, title: name, order: index + 1 }));
    const draft: TCourseImportDraftPayloadWithBlocks = {
      course: { title: 'Built', description: 'A built course', type: 'SELF_PACED', locale: 'en' },
      tags: [],
      sections: [{ externalId: 's1', title: 'Section', order: 1 }],
      lessons: lessons.map((lesson) => ({
        ...lesson,
        sectionExternalId: 's1',
        blocks: [{ type: 'html', page: { name: lesson.title, html: `<p>${lesson.title}</p>`, height: 600 } }]
      })),
      lessonLanguages: lessons.map((lesson) => ({
        lessonExternalId: lesson.externalId,
        locale: 'en',
        content: `<p>${lesson.title}</p>`
      })),
      warnings: []
    };
    const { courseId } = await publishImportDraft({
      organizationId: ids.org,
      profileId: built.author,
      draft,
      sourceArtifacts: [],
      idempotencyKey: `structure-built-${randomUUID()}`,
      createdVia: 'onboarding',
      existingCourseId
    });
    if (!built.courses.includes(courseId)) built.courses.push(courseId);

    return courseId;
  }

  /** The HTML blocks of a course's lessons in lesson order, with each page's stored file. */
  async function builtPagesOf(courseId: string) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const lessons = await db
      .select()
      .from(schema.lesson)
      .where(eq(schema.lesson.courseId, courseId))
      .orderBy(schema.lesson.order);
    const blocks = (await Promise.all(lessons.map((lesson) => getLessonBlocks(lesson.id))))
      .flat()
      .filter((block) => block.type === 'html');
    const assets = blocks.length
      ? await db
          .select()
          .from(schema.asset)
          .where(
            inArray(
              schema.asset.id,
              blocks.map((block) => block.data.assetId as string)
            )
          )
      : [];

    return blocks.map((block) => ({
      blockId: block.id,
      assetId: block.data.assetId as string,
      storageKey: assets.find((asset) => asset.id === block.data.assetId)?.storageKey ?? null
    }));
  }

  async function storedAssets(assetIds: string[]): Promise<string[]> {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const assets = await db.select().from(schema.asset).where(inArray(schema.asset.id, assetIds));

    return assetIds.filter((assetId) => assets.some((asset) => asset.id === assetId));
  }

  it('keeps a page another course shows when a built course is discarded', async () => {
    const courseId = await publishBuiltPages(['shared.html', 'own.html']);
    const [shared, own] = await builtPagesOf(courseId);
    await attachLessonBlock(await createLesson('built-page-elsewhere'), { blockId: shared.blockId });
    storage.deleted = [];

    await discardBuiltCourse(ids.org, courseId);

    expect(await storedAssets([shared.assetId, own.assetId])).toEqual([shared.assetId]);
    expect(storage.deleted).toEqual([own.storageKey]);
  });

  it('keeps a page a lesson takes while a built course is being discarded', async () => {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const courseId = await publishBuiltPages(['taken.html']);
    const [taken] = await builtPagesOf(courseId);
    const lessonId = await createLesson('taken-page-elsewhere');
    storage.deleted = [];
    let discarding: Promise<void> = Promise.resolve();

    await db.transaction(async (tx) => {
      await tx.insert(schema.assetUsage).values({
        organizationId: ids.org,
        assetId: taken.assetId,
        targetType: 'lesson',
        targetId: lessonId,
        slotType: 'lesson_html'
      });
      discarding = discardBuiltCourse(ids.org, courseId);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    await discarding;

    expect(await storedAssets([taken.assetId])).toEqual([taken.assetId]);
    expect(storage.deleted).toEqual([]);
  });

  it('keeps a page another course shows when a retry replaces a built course', async () => {
    const courseId = await publishBuiltPages(['shared.html', 'own.html']);
    const [shared, own] = await builtPagesOf(courseId);
    await attachLessonBlock(await createLesson('replaced-page-elsewhere'), { blockId: shared.blockId });
    storage.deleted = [];

    await publishBuiltPages(['retry.html'], courseId);

    const pages = await builtPagesOf(courseId);
    expect(pages).toHaveLength(1);
    expect(await storedAssets([shared.assetId, own.assetId, pages[0].assetId])).toEqual([
      shared.assetId,
      pages[0].assetId
    ]);
    expect(storage.deleted).toEqual([own.storageKey]);
  });

  it('keeps the pages of the lessons a failed replace leaves in the course', async () => {
    const courseId = await publishBuiltPages(['before.html']);
    const before = await builtPagesOf(courseId);
    storage.uploaded = [];
    storage.deleted = [];
    blockWrites.failHtml = true;

    const error = await publishBuiltPages(['after.html'], courseId)
      .then(
        () => null,
        (reason: unknown) => reason
      )
      .finally(() => {
        blockWrites.failHtml = false;
      });

    expect(String(error)).toContain('html block write failed');
    expect(await builtPagesOf(courseId)).toEqual(before);
    expect(await storedAssets([before[0].assetId])).toEqual([before[0].assetId]);
    expect(storage.deleted).toEqual(storage.uploaded);
  });

  it('keeps the page of a block written before the publish failed', async () => {
    const courseId = await publishBuiltPages(['before.html']);
    storage.deleted = [];
    blockWrites.failAfterHtml = true;

    const error = await publishBuiltPages(['after.html'], courseId)
      .then(
        () => null,
        (reason: unknown) => reason
      )
      .finally(() => {
        blockWrites.failAfterHtml = false;
      });

    const assetIds = (await builtPagesOf(courseId)).map((page) => page.assetId);
    expect(String(error)).toContain('failed after the html block was written');
    expect(assetIds).toHaveLength(2);
    expect(await storedAssets(assetIds)).toEqual(assetIds);
    expect(storage.deleted).toEqual([]);
  });

  it('keeps every note block when a legacy client writes back the note it read', async () => {
    const { lessonId } = await createTextImageTextLesson('legacy-note-round-trip');
    const blocks = await getLessonBlocks(lessonId);

    await applyLegacyLessonContent(lessonId, { note: blocksToLegacyContent(blocks).note ?? '' });

    expect(await getLessonBlocks(lessonId)).toEqual(blocks);
  });

  it('folds the other note blocks into the first when a legacy client changes the note, keeping their translations', async () => {
    const { lessonId, after } = await createTextImageTextLesson('legacy-note-change');
    await updateLessonBlockLocale(lessonId, after.id, 'fr', {
      content: '<p>Après l’image.</p>',
      expectedVersion: after.version
    });
    const read = blocksToLegacyContent(await getLessonBlocks(lessonId)).note;

    await applyLegacyLessonContent(lessonId, { note: `${read}\n<p>One more line.</p>` });

    const blocks = await getLessonBlocks(lessonId);
    expect(blocks.map((block) => block.type)).toEqual(['note', 'image']);
    expect(blocks[0].contents).toEqual({
      en: '<p>Before the image.</p>\n<p>After the image.</p>\n<p>One more line.</p>',
      fr: '<p>Après l’image.</p>'
    });

    await applyLegacyLessonContent(lessonId, { note: null }, { locale: 'fr' });

    expect((await getLessonBlocks(lessonId))[0].contents).toEqual({
      en: '<p>Before the image.</p>\n<p>After the image.</p>\n<p>One more line.</p>',
      fr: null
    });
  });

  it('gives a folded lesson its own copy of a shared first note, leaving the other lesson alone', async () => {
    const { lessonId, before } = await createTextImageTextLesson('legacy-fold-shared');
    const otherLessonId = await createLesson('legacy-fold-shared-other');
    await attachLessonBlock(otherLessonId, { blockId: before.id });

    const read = blocksToLegacyContent(await getLessonBlocks(lessonId)).note;
    await applyLegacyLessonContent(lessonId, { note: `${read}\n<p>One more line.</p>` });

    const folded = await getLessonBlocks(lessonId);
    expect(folded.map((block) => block.type)).toEqual(['note', 'image']);
    expect(folded[0].contents.en).toBe('<p>Before the image.</p>\n<p>After the image.</p>\n<p>One more line.</p>');
    expect(folded[0].id).not.toBe(before.id);

    expect(blocksToLegacyContent(await getLessonBlocks(otherLessonId)).note).toBe('<p>Before the image.</p>');
  });

  it('removes a locale from every note block without moving the notes or rewriting the other locales', async () => {
    const { lessonId, before, after } = await createTextImageTextLesson('legacy-locale-removal');
    await updateLessonBlockLocale(lessonId, before.id, 'fr', {
      content: '<p>Avant l’image.</p>',
      expectedVersion: before.version
    });
    await updateLessonBlockLocale(lessonId, after.id, 'fr', {
      content: '<p>Après l’image.</p>',
      expectedVersion: after.version
    });

    await applyLegacyLessonContent(lessonId, { note: null }, { locale: 'fr' });

    const blocks = await getLessonBlocks(lessonId);
    expect(blocks.map((block) => block.type)).toEqual(['note', 'image', 'note']);
    expect(blocks[0].contents).toEqual({ en: '<p>Before the image.</p>', fr: null });
    expect(blocks[2].contents).toEqual({ en: '<p>After the image.</p>', fr: null });
  });

  it('refuses to fold a note block whose text another writer changed after the fold read it', async () => {
    const { db } = await import('@db/drizzle');
    const { bumpBlockVersionIfVersion } = await import('@db/queries/block');
    const { lessonId, after } = await createTextImageTextLesson('legacy-fold-race');
    const read = blocksToLegacyContent(await getLessonBlocks(lessonId)).note;
    let releaseEdit: () => void = () => undefined;
    const editHeld = new Promise<void>((resolve) => {
      releaseEdit = resolve;
    });
    let editStarted: () => void = () => undefined;
    const editing = new Promise<void>((resolve) => {
      editStarted = resolve;
    });
    const edit = db.transaction(async (tx) => {
      await bumpBlockVersionIfVersion(after.id, after.version, tx);
      editStarted();
      await editHeld;
    });
    await editing;

    const fold = applyLegacyLessonContent(lessonId, { note: `${read}\n<p>One more line.</p>` });
    try {
      await vi.waitFor(
        async () => {
          const [waiting] = await db.execute<{ waiting: string }>(
            sql`select count(*) as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`
          );

          expect(Number(waiting?.waiting ?? 0)).toBeGreaterThan(0);
        },
        { timeout: 10_000, interval: 25 }
      );
    } finally {
      releaseEdit();
    }
    await edit;

    await expect(fold).rejects.toMatchObject({ code: ErrorCodes.BLOCK_VERSION_CONFLICT });
    expect((await getLessonBlocks(lessonId)).map((block) => block.type)).toEqual(['note', 'image', 'note']);
  });

  it('clears a shared note locale only in the lesson being edited, leaving the other lesson alone', async () => {
    const { lessonId, before } = await createTextImageTextLesson('legacy-clear-shared');
    const otherLessonId = await createLesson('legacy-clear-shared-other');
    const attached = await attachLessonBlock(otherLessonId, { blockId: before.id });
    await updateLessonBlockLocale(lessonId, before.id, 'fr', {
      content: '<p>Avant l’image.</p>',
      expectedVersion: attached.version
    });

    await applyLegacyLessonContent(lessonId, { note: null }, { locale: 'fr' });

    const shared = (await getLessonBlocks(otherLessonId)).find((block) => block.id === before.id);
    expect(shared?.contents.fr).toBe('<p>Avant l’image.</p>');

    const edited = (await getLessonBlocks(lessonId)).find((block) => block.type === 'note');
    expect(edited?.id).not.toBe(before.id);
    expect(edited?.contents.fr).toBeNull();
  });

  it('refuses to fold a note block whose text changed after the client read it', async () => {
    const { lessonId, after } = await createTextImageTextLesson('legacy-fold-stale-read');
    const readBlocks = await getLessonBlocks(lessonId);
    const read = blocksToLegacyContent(readBlocks).note ?? '';
    const noteVersion = blocksToLegacyContent(readBlocks).noteVersion;
    const current = (await getLessonBlocks(lessonId)).find((block) => block.id === after.id);
    if (!current) throw new Error('The note block is missing');

    await updateLessonBlockLocale(lessonId, after.id, 'en', {
      content: '<p>After the image, edited.</p>',
      expectedVersion: current.version
    });

    await expect(
      applyLegacyLessonContent(lessonId, { note: `${read}\n<p>One more line.</p>`, noteVersion })
    ).rejects.toMatchObject({
      code: ErrorCodes.BLOCK_VERSION_CONFLICT
    });

    const blocks = await getLessonBlocks(lessonId);
    expect(blocks.map((block) => block.type)).toEqual(['note', 'image', 'note']);
    expect(blocks[2].contents.en).toBe('<p>After the image, edited.</p>');
  });
});

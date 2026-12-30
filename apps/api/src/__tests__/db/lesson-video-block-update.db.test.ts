import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  movePublicApiLessonPlacementService,
  updatePublicApiLessonBlockService,
  updatePublicApiLessonPlacementService
} from '@api/services/v1/lessons/blocks';
import { updatePublicApiLessonService } from '@api/services/v1/lessons/lesson';
import { createLessonBlock, getLessonBlocks } from '@cio/core/services/block/block';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@cio/utils/errors';
import { ZPublicApiUpdateLessonBlock } from '@cio/utils/validation/public-api';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const youtubeVideo = { type: 'youtube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };
const slides = { src: 'https://docs.google.com/presentation/d/e/2PACX-test/embed', platform: 'google-slides' };
const image = { url: 'https://images.example.com/leaf.jpg', alt: 'A leaf' };

describe.skipIf(!shouldRun)('updating a lesson video block through the public API (database)', () => {
  const organizationId = randomUUID();
  const label = `lesson-video-block-${organizationId.slice(0, 8)}`;
  let actorId = '';
  let groupId = '';
  let courseId = '';
  let lessonId = '';

  beforeAll(async () => {
    const email = `${label}@block.test`;
    await db.insert(schema.organization).values({ id: organizationId, name: label });
    await db.insert(schema.role).values({ id: ROLE.ADMIN, type: 'ADMIN' }).onConflictDoNothing();
    const [user] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    actorId = user.id;
    await db.insert(schema.profile).values({ id: actorId, fullname: label, username: label, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId, profileId: actorId, roleId: ROLE.ADMIN, verified: true, status: 'ACTIVE' });
    const [group] = await db.insert(schema.group).values({ name: label, organizationId }).returning();
    groupId = group.id;
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: '', groupId, slug: label, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseId = course.id;
  });

  beforeEach(async () => {
    const slug = randomUUID();
    const [lesson] = await db.insert(schema.lesson).values({ courseId, title: slug, slug, order: 1 }).returning();
    lessonId = lesson.id;
  });

  afterAll(async () => {
    await db.delete(schema.lesson).where(eq(schema.lesson.courseId, courseId));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, organizationId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    await db.delete(schema.profile).where(eq(schema.profile.id, actorId));
    await db.delete(schema.user).where(eq(schema.user.id, actorId));
  });

  const addFrenchVideo = () => createLessonBlock(lessonId, { type: 'lesson_video', data: { language: 'fr' } });

  it.each([
    ['slides', { slides }],
    ['image', { image }],
    ['video', { video: youtubeVideo }]
  ])('refuses %s content and leaves the block as it was', async (_type, content) => {
    const block = await addFrenchVideo();
    const before = await getLessonBlocks(lessonId);
    const payload = ZPublicApiUpdateLessonBlock.parse({ expectedVersion: block.version, ...content });
    const update = updatePublicApiLessonBlockService(
      organizationId,
      actorId,
      { courseId, lessonId, blockId: block.id },
      payload
    );

    await expect(update).rejects.toMatchObject({
      code: ErrorCodes.BLOCK_INVALID_DATA,
      statusCode: 400,
      message: expect.stringContaining('is a lesson_video block')
    });
    expect(await getLessonBlocks(lessonId)).toEqual(before);
  });

  it('still updates a block with content of its own type', async () => {
    const block = await createLessonBlock(lessonId, { type: 'image', data: image });
    const payload = ZPublicApiUpdateLessonBlock.parse({
      expectedVersion: block.version,
      image: { ...image, alt: 'A green leaf' }
    });
    const updated = await updatePublicApiLessonBlockService(
      organizationId,
      actorId,
      { courseId, lessonId, blockId: block.id },
      payload
    );

    expect(updated.data).toMatchObject({ alt: 'A green leaf' });
  });

  it('still moves the block, changes its placement and renames its lesson', async () => {
    const block = await addFrenchVideo();
    const note = await createLessonBlock(lessonId, { type: 'note', data: {}, content: '<p>Text</p>', locale: 'en' });
    const placement = { courseId, lessonId, placementId: block.placementId };

    await movePublicApiLessonPlacementService(organizationId, actorId, placement, {
      afterPlacementId: note.placementId
    });
    await updatePublicApiLessonPlacementService(organizationId, actorId, placement, { required: true });
    await updatePublicApiLessonService(organizationId, actorId, { courseId, lessonId }, { title: 'New title' });

    const [lesson] = await db.select().from(schema.lesson).where(eq(schema.lesson.id, lessonId));
    const blocks = await getLessonBlocks(lessonId);

    expect(lesson.title).toBe('New title');
    expect(blocks.map(({ type }) => type)).toEqual(['note', 'lesson_video']);
    expect(blocks[1]).toMatchObject({ id: block.id, data: { language: 'fr' }, required: true });
  });
});

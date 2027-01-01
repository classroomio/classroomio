import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db, type DbOrTxClient } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const effects = vi.hoisted(() => ({
  invalidateAnalyticsCourseStructure: vi.fn(async () => undefined),
  invalidateOrgStats: vi.fn(async () => undefined),
  captureServerEvent: vi.fn(),
  emitCourseWebhookEvent: vi.fn(async () => undefined)
}));

vi.mock('@cio/core/utils/redis/analytics-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateAnalyticsCourseStructure: effects.invalidateAnalyticsCourseStructure
}));
vi.mock('@cio/core/utils/redis/org-stats-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateOrgStats: effects.invalidateOrgStats
}));
vi.mock('@cio/core/services/posthog', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureServerEvent: effects.captureServerEvent
}));
vi.mock('@cio/core/services/webhook/emit', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  emitCourseWebhookEvent: effects.emitCourseWebhookEvent
}));

const { createCourse } = await import('@cio/core/services/course/course');
const { createCourseSection, updateCourseSectionService } = await import('@cio/core/services/course/section');
const { createLesson, updateLessonService } = await import('@cio/core/services/lesson/lesson');
const { createLessonBlock, updateLessonBlock } = await import('@cio/core/services/block/block');
const { createExercise, replaceExerciseService } = await import('@cio/core/services/exercise/exercise');
const { runSideEffects } = await import('@cio/core/utils/join-transaction');
type TJoinTransaction = import('@cio/core/utils/join-transaction').TJoinTransaction;

type TExerciseView = { questions: Array<{ title: string; points: number; options: unknown[] }> };
const questionsOf = (exercise: unknown) => (exercise as TExerciseView).questions;
const blockTypesOf = (lesson: unknown) =>
  (lesson as { blocks: Array<{ type: string }> }).blocks.map((block) => block.type);

const BACKDATED = '2020-01-01T00:00:00.000Z';
const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type Workspace = { organizationId: string; userId: string };

describe.skipIf(!shouldRun)('core content create and update services (database)', () => {
  const workspaces: Workspace[] = [];

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.questionType).values({ id: 1, label: 'Radio', typename: 'radio' }).onConflictDoNothing();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function createWorkspace() {
    const label = `content-services-${randomUUID()}`;
    const [organization] = await db.insert(schema.organization).values({ name: label }).returning();
    const [user] = await db
      .insert(schema.user)
      .values({ name: label, email: `${label}@example.com`, emailVerified: true })
      .returning();
    const [profile] = await db
      .insert(schema.profile)
      .values({ id: user.id, fullname: label, username: label })
      .returning();
    workspaces.push({ organizationId: organization.id, userId: user.id });

    return { organizationId: organization.id, profileId: profile.id };
  }

  async function isBackdated(courseId: string) {
    const [row] = await db
      .select({ updatedAt: schema.course.updatedAt })
      .from(schema.course)
      .where(eq(schema.course.id, courseId));

    return new Date(row!.updatedAt!).getTime() === new Date(BACKDATED).getTime();
  }

  async function backdateCourse(courseId: string, client: DbOrTxClient = db) {
    await client.update(schema.course).set({ updatedAt: BACKDATED }).where(eq(schema.course.id, courseId));
  }

  async function removeWorkspace({ organizationId, userId }: Workspace) {
    const groups = await db
      .select({ id: schema.group.id })
      .from(schema.group)
      .where(eq(schema.group.organizationId, organizationId));
    const groupIds = groups.map((row) => row.id);

    if (groupIds.length > 0) {
      const courseIds = (
        await db.select({ id: schema.course.id }).from(schema.course).where(inArray(schema.course.groupId, groupIds))
      ).map((row) => row.id);

      if (courseIds.length > 0) {
        const lessonIds = (
          await db
            .select({ id: schema.lesson.id })
            .from(schema.lesson)
            .where(inArray(schema.lesson.courseId, courseIds))
        ).map((row) => row.id);
        if (lessonIds.length > 0) {
          await db.delete(schema.lessonRevision).where(inArray(schema.lessonRevision.lessonId, lessonIds));
          await db.delete(schema.blockPlacement).where(inArray(schema.blockPlacement.lessonId, lessonIds));
        }
        await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courseIds));
        await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
        await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
        await db.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, courseIds));
        await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
      }

      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }

    await db.delete(schema.block).where(eq(schema.block.organizationId, organizationId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    await db.delete(schema.profile).where(eq(schema.profile.id, userId));
    await db.delete(schema.user).where(eq(schema.user.id, userId));
  }

  afterEach(async () => {
    while (workspaces.length > 0) {
      await removeWorkspace(workspaces.pop()!);
    }
  });

  it('creates a course with its group, tutor and welcome post, then reports it', async () => {
    const { organizationId, profileId } = await createWorkspace();

    const result = await createCourse(
      profileId,
      { title: 'Course', description: '<p>Hi</p><script>x</script>', organizationId, type: 'SELF_PACED' },
      'mcp'
    );

    expect(result.activityId).toBeNull();
    expect(result.course).toMatchObject({ title: 'Course', createdVia: 'mcp', groupId: result.groupId });
    expect(result.course.description).not.toContain('<script>');

    const [member] = await db.select().from(schema.groupmember).where(eq(schema.groupmember.id, result.memberId));
    expect(member).toMatchObject({ groupId: result.groupId, profileId, roleId: ROLE.TUTOR });
    const posts = await db
      .select()
      .from(schema.courseNewsfeed)
      .where(eq(schema.courseNewsfeed.courseId, result.course.id));
    expect(posts).toHaveLength(1);

    expect(effects.invalidateOrgStats).toHaveBeenCalledWith(organizationId);
    expect(effects.captureServerEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'course_created',
        distinctId: profileId,
        orgId: organizationId,
        properties: expect.objectContaining({ course_id: result.course.id, source: 'mcp' })
      })
    );
  });

  it('creates and updates a section and a lesson, with slugs, blocks and side effects', async () => {
    const { organizationId, profileId } = await createWorkspace();
    const { course } = await createCourse(profileId, {
      title: 'Course',
      description: '',
      organizationId,
      type: 'SELF_PACED'
    });
    vi.clearAllMocks();

    const section = await createCourseSection(
      course.id,
      { title: 'Week 1', courseId: course.id, order: 1 },
      'public_api'
    );
    expect(section).toMatchObject({ title: 'Week 1', courseId: course.id, createdVia: 'public_api' });
    expect(effects.invalidateAnalyticsCourseStructure).toHaveBeenCalledWith(course.id);

    await backdateCourse(course.id);
    const first = await createLesson(
      course.id,
      { title: 'Intro', courseId: course.id, sectionId: section.id, order: 1, note: '<p>Hello</p>' },
      { createdVia: 'public_api', actorProfileId: profileId }
    );
    const second = await createLesson(
      course.id,
      { title: 'Intro', courseId: course.id, sectionId: section.id, order: 2 },
      { createdVia: 'public_api' }
    );

    expect(first).toMatchObject({ slug: 'intro', createdVia: 'public_api', sectionId: section.id });
    expect(second.slug).toBe('intro-2');
    expect(blockTypesOf(first)).toEqual(['note']);
    expect(first.note).toContain('Hello');
    expect(await isBackdated(course.id)).toBe(false);
    expect(effects.emitCourseWebhookEvent).not.toHaveBeenCalled();

    const { course: otherCourse } = await createCourse(profileId, {
      title: 'Other',
      description: '',
      organizationId,
      type: 'SELF_PACED'
    });
    await expect(
      createLesson(otherCourse.id, { title: 'Stray', courseId: otherCourse.id, sectionId: section.id, order: 1 })
    ).rejects.toMatchObject({ statusCode: 404 });

    vi.clearAllMocks();
    const renamedSection = await updateCourseSectionService(section.id, { title: 'Week one' });
    expect(renamedSection.title).toBe('Week one');
    expect(effects.invalidateAnalyticsCourseStructure).toHaveBeenCalledWith(course.id);

    await backdateCourse(course.id);
    vi.clearAllMocks();
    const renamedLesson = await updateLessonService(first.id, { title: 'Welcome', note: '<p>Updated</p>' });
    expect(renamedLesson.title).toBe('Welcome');
    expect(renamedLesson.note).toContain('Updated');
    expect(await isBackdated(course.id)).toBe(false);
    expect(effects.invalidateAnalyticsCourseStructure).toHaveBeenCalledWith(course.id);
    expect(effects.emitCourseWebhookEvent).not.toHaveBeenCalled();
  });

  it('emits the session webhook only for a lesson created with a session date', async () => {
    const { organizationId, profileId } = await createWorkspace();
    const { course } = await createCourse(profileId, {
      title: 'Course',
      description: '',
      organizationId,
      type: 'LIVE_CLASS'
    });

    const lesson = await createLesson(
      course.id,
      { title: 'Live', courseId: course.id, order: 1, lessonAt: '2030-01-01T10:00:00.000Z' },
      { actorProfileId: profileId }
    );

    expect(effects.emitCourseWebhookEvent).toHaveBeenCalledWith(
      course.id,
      'lesson.session.scheduled',
      expect.objectContaining({ lessonId: lesson.id, previousStartsAt: null, actorProfileId: profileId })
    );
  });

  it('adds image and flashcards blocks and updates one', async () => {
    const { organizationId, profileId } = await createWorkspace();
    const { course } = await createCourse(profileId, {
      title: 'Course',
      description: '',
      organizationId,
      type: 'SELF_PACED'
    });
    const lesson = await createLesson(course.id, { title: 'Lesson', courseId: course.id, order: 1 });

    await backdateCourse(course.id);
    const image = await createLessonBlock(
      lesson.id,
      { type: 'image', data: { url: 'https://example.com/a.png', alt: 'A' } },
      { actorProfileId: profileId, source: 'api' }
    );
    const cards = await createLessonBlock(lesson.id, {
      type: 'flashcards',
      data: { cards: [{ id: 'c1', question: 'Q', answer: 'A' }] }
    });

    expect(image).toMatchObject({ type: 'image', lessonId: lesson.id, version: 1, usageCount: 1 });
    expect(cards.type).toBe('flashcards');
    expect(await isBackdated(course.id)).toBe(false);

    const updated = await updateLessonBlock(lesson.id, image.id, {
      data: { url: 'https://example.com/b.png', alt: 'B' },
      expectedVersion: image.version
    });
    expect(updated.data).toMatchObject({ url: 'https://example.com/b.png', alt: 'B' });
    expect(updated.version).toBe(2);

    await expect(
      updateLessonBlock(lesson.id, image.id, { data: { url: 'https://example.com/c.png' }, expectedVersion: 1 })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('creates an exercise with questions and replaces them', async () => {
    const { organizationId, profileId } = await createWorkspace();
    const { course } = await createCourse(profileId, {
      title: 'Course',
      description: '',
      organizationId,
      type: 'SELF_PACED'
    });
    vi.clearAllMocks();

    await backdateCourse(course.id);
    const exercise = await createExercise(
      {
        title: 'Quiz',
        courseId: course.id,
        order: 1,
        questions: [
          {
            question: 'Pick one',
            questionTypeId: 1,
            points: 2,
            options: [
              { label: 'Right', isCorrect: true },
              { label: 'Wrong', isCorrect: false }
            ]
          }
        ]
      },
      'public_api'
    );

    expect(exercise).toMatchObject({ title: 'Quiz', slug: 'quiz', createdVia: 'public_api', courseId: course.id });
    expect(questionsOf(exercise)).toHaveLength(1);
    expect(questionsOf(exercise)[0]).toMatchObject({ title: 'Pick one', points: 2 });
    expect(questionsOf(exercise)[0].options).toHaveLength(2);
    expect(await isBackdated(course.id)).toBe(false);
    expect(effects.invalidateAnalyticsCourseStructure).toHaveBeenCalledWith(course.id);

    vi.clearAllMocks();
    const replaced = await replaceExerciseService(exercise.id, {
      title: 'Quiz v2',
      questions: [
        { question: 'First', questionTypeId: 1, points: 1, options: [{ label: 'Yes', isCorrect: true }] },
        { question: 'Second', questionTypeId: 1, points: 1, options: [{ label: 'No', isCorrect: true }] }
      ]
    });

    expect(replaced.title).toBe('Quiz v2');
    expect(questionsOf(replaced).map((question) => question.title)).toEqual(['First', 'Second']);
    expect(effects.invalidateAnalyticsCourseStructure).toHaveBeenCalledWith(course.id);
  });

  describe("inside a caller's transaction", () => {
    class Abort extends Error {}

    async function buildCourse(join: TJoinTransaction, organizationId: string, profileId: string) {
      const { course } = await createCourse(
        profileId,
        { title: 'Imported', description: '', organizationId, type: 'SELF_PACED' },
        'import',
        join
      );
      await backdateCourse(course.id, join.tx);
      const section = await createCourseSection(
        course.id,
        { title: 'Week 1', courseId: course.id, order: 1 },
        'import',
        join
      );
      const first = await createLesson(
        course.id,
        { title: 'Intro', courseId: course.id, sectionId: section.id, order: 1, note: '<p>Hello</p>' },
        { createdVia: 'import', join }
      );
      const second = await createLesson(
        course.id,
        { title: 'Intro', courseId: course.id, sectionId: section.id, order: 2 },
        { createdVia: 'import', join }
      );
      const image = await createLessonBlock(
        first.id,
        { type: 'image', data: { url: 'https://example.com/a.png' } },
        { source: 'api', join }
      );
      await createLessonBlock(
        first.id,
        { type: 'flashcards', data: { cards: [{ id: 'c1', question: 'Q', answer: 'A' }] } },
        { join }
      );
      const exercise = await createExercise(
        {
          title: 'Quiz',
          courseId: course.id,
          sectionId: section.id,
          order: 3,
          questions: [{ question: 'Pick', questionTypeId: 1, points: 1, options: [{ label: 'Yes', isCorrect: true }] }]
        },
        'import',
        join
      );

      await updateCourseSectionService(section.id, { title: 'Week one' }, join);
      await updateLessonService(second.id, { title: 'Recap', note: '<p>Again</p>' }, { join });
      await updateLessonBlock(
        first.id,
        image.id,
        { data: { url: 'https://example.com/b.png' }, expectedVersion: image.version },
        { join }
      );
      await replaceExerciseService(
        exercise.id,
        { title: 'Quiz v2', questions: [{ question: 'New', questionTypeId: 1, points: 1 }] },
        join
      );

      return { course, section, first, second, image, exercise };
    }

    it("reads a new block's video asset through the caller's transaction", async () => {
      const { organizationId, profileId } = await createWorkspace();

      const title = await db
        .transaction(async (tx) => {
          const join: TJoinTransaction = { tx, sideEffects: [] };
          const { course } = await createCourse(
            profileId,
            { title: 'Imported', description: '', organizationId, type: 'SELF_PACED' },
            'import',
            join
          );
          const lesson = await createLesson(
            course.id,
            { title: 'Watch', courseId: course.id, order: 1 },
            { createdVia: 'import', join }
          );
          const [asset] = await tx
            .insert(schema.asset)
            .values({ organizationId, title: 'Lecture from the asset' })
            .returning();
          const video = await createLessonBlock(
            lesson.id,
            { type: 'video', data: { type: 'upload', link: '', assetId: asset.id } },
            { join }
          );

          throw new Abort((video.data as { metadata?: { title?: string } }).metadata?.title);
        })
        .catch((error: unknown) => (error instanceof Abort ? error.message : Promise.reject(error)));

      expect(title).toBe('Lecture from the asset');
    });

    it('rolls back every create and update when the caller throws, and runs no side effects', async () => {
      const { organizationId, profileId } = await createWorkspace();
      const join: TJoinTransaction = { tx: db, sideEffects: [] };
      let built: Awaited<ReturnType<typeof buildCourse>> | undefined;

      await expect(
        db.transaction(async (tx) => {
          join.tx = tx;
          built = await buildCourse(join, organizationId, profileId);
          throw new Abort();
        })
      ).rejects.toBeInstanceOf(Abort);

      expect(built?.second.slug).toBe('intro-2');
      expect(questionsOf(built?.exercise)).toHaveLength(1);
      const groups = await db.select().from(schema.group).where(eq(schema.group.organizationId, organizationId));
      expect(groups).toHaveLength(0);
      const courses = await db.select().from(schema.course).where(eq(schema.course.id, built!.course.id));
      expect(courses).toHaveLength(0);
      const blocks = await db.select().from(schema.block).where(eq(schema.block.organizationId, organizationId));
      expect(blocks).toHaveLength(0);

      expect(join.sideEffects.length).toBeGreaterThan(0);
      expect(effects.invalidateOrgStats).not.toHaveBeenCalled();
      expect(effects.captureServerEvent).not.toHaveBeenCalled();
      expect(effects.invalidateAnalyticsCourseStructure).not.toHaveBeenCalled();
    });

    it('commits everything together, then runs the queued side effects when the caller asks', async () => {
      const { organizationId, profileId } = await createWorkspace();
      const join: TJoinTransaction = { tx: db, sideEffects: [] };

      const built = await db.transaction(async (tx) => {
        join.tx = tx;
        return buildCourse(join, organizationId, profileId);
      });

      const lessons = await db.select().from(schema.lesson).where(eq(schema.lesson.courseId, built.course.id));
      expect(lessons.map((lesson) => [lesson.slug, lesson.title]).sort()).toEqual([
        ['intro', 'Intro'],
        ['intro-2', 'Recap']
      ]);
      const [section] = await db
        .select()
        .from(schema.courseSection)
        .where(eq(schema.courseSection.id, built.section.id));
      expect(section.title).toBe('Week one');
      const [exercise] = await db.select().from(schema.exercise).where(eq(schema.exercise.id, built.exercise.id));
      expect(exercise.title).toBe('Quiz v2');
      const [image] = await db.select().from(schema.block).where(eq(schema.block.id, built.image.id));
      expect(image.data).toMatchObject({ url: 'https://example.com/b.png' });

      expect(await isBackdated(built.course.id)).toBe(true);
      expect(effects.invalidateOrgStats).not.toHaveBeenCalled();
      expect(effects.captureServerEvent).not.toHaveBeenCalled();
      expect(effects.invalidateAnalyticsCourseStructure).not.toHaveBeenCalled();

      await runSideEffects(join.sideEffects);

      expect(await isBackdated(built.course.id)).toBe(false);
      expect(effects.invalidateOrgStats).toHaveBeenCalledWith(organizationId);
      expect(effects.captureServerEvent).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'course_created', properties: expect.objectContaining({ source: 'import' }) })
      );
      expect(effects.invalidateAnalyticsCourseStructure).toHaveBeenCalledWith(built.course.id);
      expect(effects.emitCourseWebhookEvent).not.toHaveBeenCalled();
    });

    it('keeps running the queued side effects after one of them fails', async () => {
      const ran: string[] = [];

      await runSideEffects([
        async () => {
          ran.push('first');
          throw new Error('cache down');
        },
        async () => {
          ran.push('second');
        }
      ]);

      expect(ran).toEqual(['first', 'second']);
    });

    it('queues the session webhook instead of sending it', async () => {
      const { organizationId, profileId } = await createWorkspace();
      const join: TJoinTransaction = { tx: db, sideEffects: [] };

      const lesson = await db.transaction(async (tx) => {
        join.tx = tx;
        const { course } = await createCourse(
          profileId,
          { title: 'Live', description: '', organizationId, type: 'LIVE_CLASS' },
          'import',
          join
        );
        return createLesson(
          course.id,
          { title: 'Live', courseId: course.id, order: 1, lessonAt: '2030-01-01T10:00:00.000Z' },
          { join }
        );
      });

      expect(effects.emitCourseWebhookEvent).not.toHaveBeenCalled();
      await runSideEffects(join.sideEffects);
      expect(effects.emitCourseWebhookEvent).toHaveBeenCalledWith(
        lesson.courseId,
        'lesson.session.scheduled',
        expect.objectContaining({ lessonId: lesson.id })
      );
    });
  });
});

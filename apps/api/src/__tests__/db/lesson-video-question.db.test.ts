import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ userId: '' }));
const digDeeper = vi.hoisted(() => ({ isEnabled: true }));

vi.mock('@cio/utils/constants/lesson-video', () => ({
  get IS_DIG_DEEPER_ENABLED() {
    return digDeeper.isEnabled;
  }
}));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (
    c: { set: (key: string, value: unknown) => void; json: (body: unknown, status: 401) => Response },
    next: () => Promise<void>
  ) => {
    if (!session.userId) return c.json({ success: false }, 401);

    c.set('user', { id: session.userId });
    await next();
  }
}));

import { Hono } from '@api/utils/hono';
import { courseDigDeeperRouter } from '@api/routes/course/dig-deeper';
import { lessonDigDeeperRouter } from '@api/routes/course/lesson-dig-deeper';
import { env } from '@cio/core/config/env';
import { db } from '@cio/db/drizzle';
import { insertOrgEntitlementOverride } from '@cio/db/queries/limits';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const app = new Hono()
  .route('/course/:courseId/lesson/:lessonId/dig-deeper', lessonDigDeeperRouter)
  .route('/course/:courseId/dig-deeper', courseDigDeeperRouter);

interface School {
  organizationId: string;
  courseId: string;
  lessonId: string;
  otherLessonId: string;
  students: string[];
  tutor: string;
}

describe.skipIf(!shouldRun)('questions about a lesson video (database)', () => {
  const service = { calls: [] as { path: string; body: Record<string, unknown> }[], fails: false, delayMs: 0 };
  const schools: School[] = [];
  const profileIds: string[] = [];

  async function addProfile(school: { organizationId: string; groupId: string }, roleId: number) {
    const tag = randomUUID().slice(0, 8);
    const email = `${tag}@dig-deeper.test`;
    const [user] = await db.insert(schema.user).values({ name: tag, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: `Name ${tag}`, username: tag, email });
    await db.insert(schema.organizationmember).values({
      organizationId: school.organizationId,
      profileId: user.id,
      roleId,
      verified: true,
      status: 'ACTIVE'
    });
    await db.insert(schema.groupmember).values({ groupId: school.groupId, profileId: user.id, roleId });
    profileIds.push(user.id);

    return user.id;
  }

  async function setPlan(orgId: string, planName: 'STARTER' | 'GROWTH' | 'SCALE') {
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
    await db.insert(schema.organizationPlan).values({ orgId, planName, isActive: true });
  }

  /** What the account of a school has already used this month. */
  async function setUsed(school: School, used: { answers?: number; unanswered?: number; videos?: number }) {
    const periodStart = startOfCurrentMonthUtc().toISOString().slice(0, 10);
    await db
      .insert(schema.lessonVideoQuestionUsage)
      .values({ organizationId: school.organizationId, profileId: null, periodStart, ...used });
  }

  async function addSchool(parentOrganizationId?: string): Promise<School> {
    const organizationId = randomUUID();
    const label = `dig-deeper-${organizationId.slice(0, 8)}`;
    await db
      .insert(schema.organization)
      .values({ id: organizationId, name: label, siteName: label, parentOrganizationId });
    if (!parentOrganizationId) await setPlan(organizationId, 'SCALE');
    const [group] = await db.insert(schema.group).values({ name: label, organizationId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: '', groupId: group.id, slug: label, isPublished: true, status: 'ACTIVE' })
      .returning();
    const [lesson, otherLesson] = await db
      .insert(schema.lesson)
      .values([
        { courseId: course.id, title: 'Leaves', slug: `${label}-1`, order: 1, isUnlocked: true },
        { courseId: course.id, title: 'Roots', slug: `${label}-2`, order: 2, isUnlocked: true }
      ])
      .returning();
    await db.insert(schema.lessonVideoRef).values(
      [lesson, otherLesson].map(({ id }) => ({
        organizationId,
        courseId: course.id,
        lessonId: id,
        serviceVideoId: `video-${id}`,
        contentHash: 'a'.repeat(64),
        language: 'en',
        status: 'published'
      }))
    );

    const ids = { organizationId, groupId: group.id };
    const students = [await addProfile(ids, ROLE.STUDENT), await addProfile(ids, ROLE.STUDENT)];
    const tutor = await addProfile(ids, ROLE.TUTOR);
    const school = {
      organizationId,
      courseId: course.id,
      lessonId: lesson.id,
      otherLessonId: otherLesson.id,
      students,
      tutor
    };
    schools.push(school);

    return school;
  }

  async function send(userId: string, method: string, path: string, body?: unknown) {
    session.userId = userId;
    const response = await app.request(path, {
      method,
      ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {})
    });

    const data = await response.json();

    return { status: response.status, body: data };
  }

  const lessonPath = (school: School, lessonId = school.lessonId) =>
    `/course/${school.courseId}/lesson/${lessonId}/dig-deeper`;
  const coursePath = (school: School) => `/course/${school.courseId}/dig-deeper`;
  const asked = (question: string) => ({ question, sceneIndex: 1, segmentIndex: 2, positionMs: 4_000 });
  const askAt = (school: School, student: string, segmentIndex: number, question = 'Why are leaves green?') =>
    send(student, 'POST', `${lessonPath(school)}/questions`, { ...asked(question), segmentIndex });
  const ask = (school: School, student: string, question = 'Why are leaves green?', lessonId = school.lessonId) =>
    send(student, 'POST', `${lessonPath(school, lessonId)}/questions`, asked(question));
  const makeVideo = (school: School, student: string, questionId: string) =>
    send(student, 'POST', `${lessonPath(school)}/questions/${questionId}/video`);
  const switchOn = (school: School, enabled = true) => send(school.tutor, 'PUT', coursePath(school), { enabled });
  const callsTo = (path: string) => service.calls.filter((call) => call.path.endsWith(path));

  function answerTo(path: string, body: Record<string, unknown>) {
    const question = String(body.question ?? '');
    if (path.endsWith('/suggestions')) return { scenes: [{ index: 0, title: 'Leaves', questions: ['Why green?'] }] };
    if (path.endsWith('/questions')) {
      const outcome = question.includes('joke')
        ? 'off_topic'
        : question.includes('moon')
          ? 'not_in_lesson'
          : 'answered';
      const isAnswered = outcome === 'answered';

      return {
        answerId: `${String(body.segmentIndex)}`.padStart(24, 'a'),
        outcome,
        answer: isAnswered ? 'They reflect green light.' : null,
        isPartial: false,
        quote: isAnswered ? 'Leaves reflect green light.' : null,
        canExplain: isAnswered && !question.includes('one fact')
      };
    }

    const playback = { token: `token-for-${path}`, playerUrl: 'https://video.test/p.js', expiresAt: 'later' };
    if (path.endsWith('/follow-ups')) return { videoId: `follow-up-${body.answerId}`, durationMs: 24_000, playback };

    return playback;
  }

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'ADMIN' },
        { id: ROLE.TUTOR, type: 'TUTOR' },
        { id: ROLE.STUDENT, type: 'STUDENT' }
      ])
      .onConflictDoNothing();
    await addSchool();
    await addSchool();
  });

  beforeEach(() => {
    digDeeper.isEnabled = true;
    service.calls = [];
    service.fails = false;
    service.delayMs = 0;
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', 'service-key');
    env.PUBLIC_IS_SELFHOSTED = 'false';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const { pathname } = new URL(url);
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        service.calls.push({ path: pathname, body });
        await new Promise((resolve) => setTimeout(resolve, service.delayMs));
        if (service.fails) return Response.json({ error: { code: 'DOWN', message: 'down' } }, { status: 503 });

        return Response.json(answerTo(pathname, body));
      })
    );
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await db.delete(schema.lessonVideoQuestion);
    await db.delete(schema.lessonVideoQuestionClaim);
    await db.delete(schema.lessonVideoFollowUp);
    await db.delete(schema.lessonVideoQuestionUsage);
    await db.delete(schema.lessonVideoQuestionSetting);
  });

  afterAll(async () => {
    const organizationIds = schools.map(({ organizationId }) => organizationId);
    const courseIds = schools.map(({ courseId }) => courseId);
    await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
    await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.profileId, profileIds));
    await db.delete(schema.group).where(inArray(schema.group.organizationId, organizationIds));
    await db
      .delete(schema.organizationmember)
      .where(inArray(schema.organizationmember.organizationId, organizationIds));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, organizationIds));
    await db
      .delete(schema.organization)
      .where(
        and(inArray(schema.organization.id, organizationIds), isNotNull(schema.organization.parentOrganizationId))
      );
    await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('is off until the course team switches it on', async () => {
    const [school] = schools;
    const [student] = school.students;

    expect((await send(student, 'GET', lessonPath(school))).body.data.canAsk).toBe(false);
    expect((await ask(school, student)).status).toBe(403);
    expect((await send(student, 'PUT', coursePath(school), { enabled: true })).status).toBe(403);
    expect(service.calls).toHaveLength(0);

    await switchOn(school);

    expect((await send(student, 'GET', lessonPath(school))).body.data.canAsk).toBe(true);
    expect((await ask(school, student)).status).toBe(200);
  });

  it('is gone while the feature is switched off, and has everything back afterwards', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const { body: first } = await ask(school, student);
    service.calls = [];

    digDeeper.isEnabled = false;
    const requests: [string, string, string, unknown?][] = [
      [student, 'GET', lessonPath(school)],
      [student, 'POST', `${lessonPath(school)}/questions`, asked('Why do leaves fall?')],
      [student, 'POST', `${lessonPath(school)}/questions/${first.data.question.id}/video`],
      [school.tutor, 'GET', coursePath(school)],
      [school.tutor, 'PUT', coursePath(school), { enabled: false }]
    ];
    for (const [userId, method, path, body] of requests) {
      session.userId = userId;
      const headers = { 'content-type': 'application/json' };
      const response = await app.request(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      expect(response.status, `${method} ${path}`).toBe(404);
    }
    expect(service.calls).toHaveLength(0);

    digDeeper.isEnabled = true;
    const { body: state } = await send(student, 'GET', lessonPath(school));
    expect(state.data.canAsk).toBe(true);
    expect(state.data.questions).toHaveLength(1);
  });

  it('sends the service the question and the position, and nothing about the student', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const { body } = await ask(school, student);

    expect(body.data.question).toMatchObject({
      outcome: 'answered',
      answer: 'They reflect green light.',
      hasVideo: false
    });
    expect(body.data.left).toMatchObject({ answers: 39, videos: 5, videoLimit: 5 });
    expect(service.calls).toEqual([
      {
        path: `/v1/videos/video-${school.lessonId}/questions`,
        body: {
          organizationId: school.organizationId,
          lessonId: school.lessonId,
          question: 'Why are leaves green?',
          sceneIndex: 1,
          segmentIndex: 2
        }
      }
    ]);
  });

  it('answers a repeated question from the saved answer without a second use', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const first = await ask(school, student);
    const second = await ask(school, student, '  why are LEAVES green');

    expect(second.body.data.question.id).toBe(first.body.data.question.id);
    expect(second.body.data.left.answers).toBe(39);
    expect(callsTo('/questions')).toHaveLength(1);
  });

  it('hands a repeated question back at the place it was asked from this time', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    await ask(school, student);
    const again = await send(student, 'POST', `${lessonPath(school)}/questions`, {
      ...asked('Why are leaves green?'),
      sceneIndex: 3,
      positionMs: 9_000
    });

    expect(again.body.data.question).toMatchObject({ sceneIndex: 3, positionMs: 9_000 });
  });

  it('keeps questions apart that differ only in a symbol', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const plus = await ask(school, student, 'What is 2+3?');
    const minus = await ask(school, student, 'What is 2-3?');

    expect(minus.body.data.question.id).not.toBe(plus.body.data.question.id);
    expect(callsTo('/questions')).toHaveLength(2);
  });

  it('counts one answer when the same question arrives twice at once', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    service.delayMs = 50;
    const [first, second] = await Promise.all([ask(school, student), ask(school, student)]);

    expect(first.body.data.question.id).toBe(second.body.data.question.id);
    expect((await send(student, 'GET', lessonPath(school))).body.data.left.answers).toBe(39);
  });

  it('asks once when one question arrives from many places in the video at once', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    service.delayMs = 50;
    const answers = await Promise.all(Array.from({ length: 40 }, (_, segment) => askAt(school, student, segment)));

    expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200]));
    expect(new Set(answers.map(({ body }) => body.data.question.id)).size).toBe(1);
    expect(callsTo('/questions')).toHaveLength(1);
    expect((await send(student, 'GET', lessonPath(school))).body.data.left.answers).toBe(39);
  });

  it('counts every answer it pays for when bursts of repeats use up the month', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    vi.stubEnv('LESSON_VIDEO_STUDENT_MONTHLY_ANSWERS', '4');
    for (let round = 0; round < 6; round += 1) {
      await Promise.all(
        Array.from({ length: 5 }, (_, segment) => askAt(school, student, segment, `Why number ${round}?`))
      );
    }

    expect(callsTo('/questions')).toHaveLength(4);
    expect((await send(student, 'GET', lessonPath(school))).body.data.left.answers).toBe(0);
  });

  it('asks once for a burst the service fails, and again when the student retries', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    service.delayMs = 50;
    service.fails = true;
    const failed = await Promise.all(Array.from({ length: 10 }, (_, segment) => askAt(school, student, segment)));

    expect(failed.every(({ status }) => status >= 500)).toBe(true);
    expect(callsTo('/questions')).toHaveLength(1);

    service.fails = false;

    expect((await ask(school, student)).status).toBe(200);
    expect((await send(student, 'GET', lessonPath(school))).body.data.left.answers).toBe(39);
  });

  it('takes over a question whose request never finished', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    await db.insert(schema.lessonVideoQuestionClaim).values({
      profileId: student,
      lessonId: school.lessonId,
      serviceVideoId: `video-${school.lessonId}`,
      questionKey: 'why are leaves green',
      startedAt: new Date(Date.now() - 120_000).toISOString()
    });

    expect((await ask(school, student)).status).toBe(200);
    expect(callsTo('/questions')).toHaveLength(1);
  });

  it('refuses questions that are too short, too long or have no letters', async () => {
    const [school] = schools;
    await switchOn(school);

    for (const question of ['', 'ab', '?!?!', 'a'.repeat(201)]) {
      expect((await ask(school, school.students[0], question)).status).toBe(400);
    }
    expect(service.calls).toHaveLength(0);
  });

  it('keeps a student inside the limit when many questions arrive at once', async () => {
    vi.stubEnv('LESSON_VIDEO_STUDENT_MONTHLY_ANSWERS', '3');
    const [school] = schools;
    const [student, classmate] = school.students;
    await switchOn(school);
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, at) => ask(school, student, `Question number ${at}`))
    );

    expect(answers.filter(({ status }) => status === 200)).toHaveLength(3);
    expect(
      answers.filter(({ status }) => status === 429).every(({ body }) => body.code === 'LESSON_VIDEO_QUESTION_LIMIT')
    ).toBe(true);
    expect(callsTo('/questions')).toHaveLength(3);
    expect((await ask(school, classmate)).status).toBe(200);
  });

  it('leaves the answers alone for questions the lesson does not answer and limits those on their own', async () => {
    vi.stubEnv('LESSON_VIDEO_STUDENT_MONTHLY_UNANSWERED', '2');
    const [school] = schools;
    const [student, classmate] = school.students;
    await switchOn(school);
    const missing = await ask(school, student, 'What is the moon made of?');
    const offTopic = await ask(school, student, 'Tell me a joke');

    expect([missing.status, offTopic.status]).toEqual([200, 200]);
    expect(offTopic.body.data.left.answers).toBe(40);

    const refused = await ask(school, student);

    expect(refused.status).toBe(429);
    expect(refused.body.code).toBe('LESSON_VIDEO_UNANSWERED_LIMIT');
    expect(callsTo('/questions')).toHaveLength(2);
    expect((await ask(school, classmate)).body.data.left.answers).toBe(39);
  });

  it('never lets more unanswered questions through than the limit when they arrive at once', async () => {
    vi.stubEnv('LESSON_VIDEO_STUDENT_MONTHLY_UNANSWERED', '3');
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    service.delayMs = 50;
    await Promise.all(Array.from({ length: 8 }, (_, at) => ask(school, student, `Is the moon round, part ${at}`)));

    expect(callsTo('/questions')).toHaveLength(3);
    expect((await send(student, 'GET', lessonPath(school))).body.data.left.answers).toBe(40);
  });

  it('keeps an organization inside its own limit and leaves the next one alone', async () => {
    vi.stubEnv('LESSON_VIDEO_ORGANIZATION_MONTHLY_ANSWERS', '2');
    const [school, otherSchool] = schools;
    await switchOn(school);
    await switchOn(otherSchool);
    const [student, classmate] = school.students;
    const answers = await Promise.all([
      ask(school, student, 'First question'),
      ask(school, student, 'Second question'),
      ask(school, classmate, 'Third question'),
      ask(school, classmate, 'Fourth question')
    ]);

    expect(answers.filter(({ status }) => status === 200)).toHaveLength(2);
    expect(answers.find(({ status }) => status === 429)?.body.code).toBe('LESSON_VIDEO_QUESTION_ORGANIZATION_LIMIT');
    expect((await ask(otherSchool, otherSchool.students[0])).status).toBe(200);

    const lefts = await Promise.all(
      [student, classmate].map(async (id) => (await send(id, 'GET', lessonPath(school))).body.data.left.answers)
    );
    expect(lefts[0] + lefts[1]).toBe(78);
  });

  it('gives the use back when the service fails', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    service.fails = true;

    expect((await ask(school, student)).status).toBeGreaterThanOrEqual(500);

    service.fails = false;
    const { body } = await ask(school, student);
    service.fails = true;
    expect((await makeVideo(school, student, body.data.question.id)).status).toBeGreaterThanOrEqual(500);

    expect((await send(student, 'GET', lessonPath(school))).body.data.left).toMatchObject({ answers: 39, videos: 5 });
    service.fails = false;
    expect((await makeVideo(school, student, body.data.question.id)).status).toBe(200);
  });

  it('makes a follow-up once, refuses a second one at the same time and reopens it for free', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const { body } = await ask(school, student);
    const questionId = body.data.question.id;
    service.delayMs = 50;
    const both = await Promise.all([makeVideo(school, student, questionId), makeVideo(school, student, questionId)]);

    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);

    const reopened = await makeVideo(school, student, questionId);

    expect(reopened.body.data).toMatchObject({ playerOrigin: 'https://video.test', left: { videos: 4 } });
    expect(callsTo('/follow-ups')).toHaveLength(1);
    expect(callsTo('/playback')[0]!.body).toMatchObject({ viewer: 'student', lessonId: school.lessonId });
  });

  it('closes the questions and follow-ups of a student while the switch is off, and deletes none of them', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const { id } = (await ask(school, student)).body.data.question;
    await makeVideo(school, student, id);
    await switchOn(school, false);
    service.calls = [];
    const refused = await makeVideo(school, student, id);
    const closed = await send(student, 'GET', lessonPath(school));

    expect(refused).toMatchObject({ status: 403, body: { code: 'LESSON_VIDEO_QUESTIONS_OFF' } });
    expect(closed.body.data).toMatchObject({ canAsk: false, questions: [] });
    expect(service.calls).toHaveLength(0);

    await switchOn(school);
    const reopened = await makeVideo(school, student, id);
    const opened = await send(student, 'GET', lessonPath(school));

    expect(reopened.status).toBe(200);
    expect(opened.body.data.questions).toMatchObject([{ id, hasVideo: true }]);
    expect(opened.body.data.left).toMatchObject({ answers: 39, videos: 4 });
    expect(callsTo('/follow-ups')).toHaveLength(0);
  });

  it('makes no follow-up for a question the lesson does not answer', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const { body } = await ask(school, student, 'What is the moon made of?');

    expect(body.data.question).toMatchObject({ outcome: 'not_in_lesson', answer: null, quote: null });
    expect((await makeVideo(school, student, body.data.question.id)).status).toBe(404);
    expect(callsTo('/follow-ups')).toHaveLength(0);
  });

  it('keeps a question from classmates, other schools, other lessons and the course team', async () => {
    const [school, otherSchool] = schools;
    const [student, classmate] = school.students;
    const [stranger] = otherSchool.students;
    await switchOn(school);
    await switchOn(otherSchool);
    const { body } = await ask(school, student);
    const questionId = body.data.question.id;
    await makeVideo(school, student, questionId);

    expect((await send(classmate, 'GET', lessonPath(school))).body.data.questions).toEqual([]);
    expect((await makeVideo(school, classmate, questionId)).status).toBe(404);
    expect((await makeVideo(otherSchool, stranger, questionId)).status).toBe(404);
    expect((await ask(school, stranger)).status).toBe(403);
    expect((await send(stranger, 'GET', lessonPath(school))).status).toBe(403);
    expect((await ask(school, student, 'Why?', otherSchool.lessonId)).status).toBe(404);
    expect((await send(student, 'GET', lessonPath(school, school.otherLessonId))).body.data.questions).toEqual([]);
    expect(
      (await send(student, 'POST', `${lessonPath(school, school.otherLessonId)}/questions/${questionId}/video`)).status
    ).toBe(404);
    expect((await ask(school, school.tutor)).status).toBe(403);
    expect((await send(school.tutor, 'GET', lessonPath(school))).body.data.questions).toEqual([]);
    expect((await ask(school, '')).status).toBe(401);
  });

  it('shows the course team what was asked and how often, never who asked', async () => {
    const [school, otherSchool] = schools;
    const [student, classmate] = school.students;
    await switchOn(school);
    await ask(school, student);
    await ask(school, classmate, 'why are leaves green');
    await ask(school, student, 'What is the moon made of?');
    await ask(school, student, 'Tell me a joke');
    const { body } = await send(school.tutor, 'GET', coursePath(school));

    expect(body.data.enabled).toBe(true);
    expect(body.data.questions).toMatchObject([
      { outcome: 'answered', students: 2, lessonTitle: 'Leaves', isAdded: false },
      { question: 'What is the moon made of?', outcome: 'not_in_lesson', students: 1 }
    ]);
    const text = JSON.stringify(body);
    for (const id of school.students) expect(text).not.toContain(id);
    expect(text).not.toMatch(/createdAt|profile|Name /);

    expect((await send(student, 'GET', coursePath(school))).status).toBe(403);
    expect((await send(otherSchool.tutor, 'GET', coursePath(school))).status).toBe(403);
  });

  it('shows a checked follow-up to every student under the title the teacher gave it', async () => {
    const [school, otherSchool] = schools;
    const [student, classmate] = school.students;
    await switchOn(school);
    const { body } = await ask(school, student, 'I am Ada, why are leaves green?');
    const questionId = body.data.question.id;
    const reviewPath = `${coursePath(school)}/questions/${questionId}/review`;

    expect(
      (await send(otherSchool.tutor, 'POST', `${coursePath(otherSchool)}/questions/${questionId}/review`)).status
    ).toBe(404);
    expect((await send(student, 'POST', reviewPath)).status).toBe(403);

    const review = await send(school.tutor, 'POST', reviewPath);
    const { followUpId } = review.body.data;
    const placePath = `${coursePath(school)}/follow-ups/${followUpId}`;
    const playPath = `${lessonPath(school)}/added/${followUpId}`;

    expect((await send(student, 'GET', lessonPath(school))).body.data.left.videos).toBe(5);
    expect((await send(classmate, 'GET', playPath)).status).toBe(404);
    expect((await send(student, 'PUT', placePath, { title: 'Mine' })).status).toBe(403);
    expect(
      (await send(otherSchool.tutor, 'PUT', `${coursePath(otherSchool)}/follow-ups/${followUpId}`, { title: 'Mine' }))
        .status
    ).toBe(404);

    expect((await send(school.tutor, 'PUT', placePath, { title: 'Why are leaves green?' })).status).toBe(200);
    expect((await send(classmate, 'GET', lessonPath(school))).body.data.added).toEqual([
      { id: followUpId, title: 'Why are leaves green?', durationMs: 24_000 }
    ]);
    expect((await send(classmate, 'GET', playPath)).status).toBe(200);
    expect(
      (await send(classmate, 'GET', `${lessonPath(school, school.otherLessonId)}/added/${followUpId}`)).status
    ).toBe(404);

    expect((await send(school.tutor, 'DELETE', placePath)).status).toBe(200);
    expect((await send(classmate, 'GET', playPath)).status).toBe(404);
    expect((await makeVideo(school, student, questionId)).status).toBe(200);
  });

  it('takes out the follow-up it added when two students have their own for the same question', async () => {
    const [school] = schools;
    const [student, classmate] = school.students;
    await switchOn(school);
    const askAt = (who: string, segmentIndex: number) =>
      send(who, 'POST', `${lessonPath(school)}/questions`, { ...asked('Why are leaves green?'), segmentIndex });
    const first = await askAt(student, 1);
    const second = await askAt(classmate, 2);
    const questionIds = [first.body.data.question.id, second.body.data.question.id].sort();
    const owners = new Map((await db.select().from(schema.lessonVideoQuestion)).map((row) => [row.id, row.profileId]));
    for (const id of questionIds) await makeVideo(school, owners.get(id)!, id);

    const review = await send(school.tutor, 'POST', `${coursePath(school)}/questions/${questionIds[1]}/review`);
    const { followUpId } = review.body.data;
    await send(school.tutor, 'PUT', `${coursePath(school)}/follow-ups/${followUpId}`, { title: 'Green leaves' });

    const { body } = await send(school.tutor, 'GET', coursePath(school));
    expect(body.data.questions).toMatchObject([{ students: 2, isAdded: true, followUpId }]);

    const own = await send(owners.get(questionIds[1])!, 'GET', lessonPath(school));
    expect(own.body.data.questions).toMatchObject([{ hasVideo: true, isChecked: true }]);
  });

  it('makes no video for an answer the lesson adds nothing to, for a student or the course team', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const { body } = await ask(school, student, 'What is the one fact?');
    const { id, canExplain } = body.data.question;

    expect(canExplain).toBe(false);
    expect((await makeVideo(school, student, id)).status).toBe(404);
    expect((await send(school.tutor, 'POST', `${coursePath(school)}/questions/${id}/review`)).status).toBe(404);
    expect(callsTo('/follow-ups')).toHaveLength(0);
    expect((await send(student, 'GET', lessonPath(school))).body.data).toMatchObject({
      left: { videos: 5 },
      questions: [{ canExplain: false, hasVideo: false }]
    });
    expect((await send(school.tutor, 'GET', coursePath(school))).body.data.questions).toMatchObject([
      { canExplain: false, followUpId: null }
    ]);
  });

  it('counts a video made for a review against the organization', async () => {
    vi.stubEnv('LESSON_VIDEO_ORGANIZATION_MONTHLY_FOLLOW_UPS', '0');
    const [school] = schools;
    await switchOn(school);
    const { body } = await ask(school, school.students[0]);
    const review = await send(school.tutor, 'POST', `${coursePath(school)}/questions/${body.data.question.id}/review`);

    expect(review.status).toBe(429);
    expect(callsTo('/follow-ups')).toHaveLength(0);
  });

  it('closes saved answers and stored follow-ups for students while the lesson video is unpublished', async () => {
    const [school] = schools;
    const [student, classmate] = school.students;
    await switchOn(school);
    const { id } = (await ask(school, student)).body.data.question;
    await makeVideo(school, student, id);
    const review = await send(school.tutor, 'POST', `${coursePath(school)}/questions/${id}/review`);
    const { followUpId } = review.body.data;
    await send(school.tutor, 'PUT', `${coursePath(school)}/follow-ups/${followUpId}`, { title: 'Green leaves' });
    const playPath = `${lessonPath(school)}/added/${followUpId}`;
    const setStatus = (status: 'draft' | 'published') =>
      db.update(schema.lessonVideoRef).set({ status }).where(eq(schema.lessonVideoRef.lessonId, school.lessonId));

    await setStatus('draft');

    try {
      service.calls = [];

      for (const who of [student, classmate]) {
        const state = await send(who, 'GET', lessonPath(school));
        expect(state.body.data).toMatchObject({ canAsk: false, questions: [], added: [] });
        expect(await send(who, 'GET', playPath)).toMatchObject({
          status: 404,
          body: { code: 'LESSON_VIDEO_NOT_FOUND' }
        });
      }
      expect((await makeVideo(school, student, id)).status).toBe(404);
      expect((await ask(school, student)).status).toBe(404);
      expect(service.calls).toHaveLength(0);

      expect((await send(school.tutor, 'GET', playPath)).status).toBe(200);
      expect((await send(school.tutor, 'GET', lessonPath(school))).body.data.added).toHaveLength(1);
    } finally {
      await setStatus('published');
    }

    const reopened = await send(student, 'GET', lessonPath(school));
    expect(reopened.body.data.questions).toMatchObject([{ id, hasVideo: true }]);
    expect(reopened.body.data.added).toMatchObject([{ id: followUpId }]);
    expect((await makeVideo(school, student, id)).status).toBe(200);
    expect((await send(classmate, 'GET', playPath)).status).toBe(200);
  });

  it('asks nothing while the lesson video is a draft or the service is not set up', async () => {
    const [school] = schools;
    const [student] = school.students;
    await switchOn(school);
    const ref = eq(schema.lessonVideoRef.lessonId, school.lessonId);
    await db.update(schema.lessonVideoRef).set({ status: 'draft' }).where(ref);

    expect((await send(student, 'GET', lessonPath(school))).body.data.canAsk).toBe(false);
    expect((await ask(school, student)).status).toBe(404);

    await db.update(schema.lessonVideoRef).set({ status: 'published' }).where(ref);
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', '');
    expect((await send(student, 'GET', lessonPath(school))).status).toBe(501);

    const id = randomUUID();
    const answers = [
      await makeVideo(school, student, id),
      await send(student, 'GET', `${lessonPath(school)}/added/${id}`),
      await send(school.tutor, 'POST', `${coursePath(school)}/questions/${id}/review`),
      await send(school.tutor, 'DELETE', `${coursePath(school)}/follow-ups/${id}`)
    ];

    expect(answers.map(({ status }) => status)).toEqual([501, 501, 501, 501]);
  });

  describe('the monthly limits of the plan', () => {
    const ORGANIZATION_LIMIT = { status: 429, body: { code: 'LESSON_VIDEO_QUESTION_ORGANIZATION_LIMIT' } };
    const NOT_AVAILABLE = { status: 403, body: { code: 'LESSON_VIDEO_QUESTIONS_OFF' } };
    let school: School;

    const monthOf = async (of: School) => (await send(of.tutor, 'GET', coursePath(of))).body.data.month;

    beforeEach(async () => {
      school = await addSchool();
      await setPlan(school.organizationId, 'GROWTH');
      await switchOn(school);
    });

    it('lets one of many simultaneous questions have the last answer', async () => {
      await setUsed(school, { answers: 999 });
      service.delayMs = 50;
      const [student, classmate] = school.students;
      const answers = await Promise.all(
        ['One?', 'Two?', 'Three?', 'Four?'].map((question, index) =>
          ask(school, index % 2 ? student : classmate, `Why ${question}`)
        )
      );

      expect(answers.map(({ status }) => status).sort()).toEqual([200, 429, 429, 429]);
      expect(answers.find(({ status }) => status === 429)).toMatchObject(ORGANIZATION_LIMIT);
      expect(callsTo('/questions')).toHaveLength(1);
      expect((await monthOf(school)).used.answers).toBe(1_000);

      const suggestions = await send(student, 'GET', `${lessonPath(school)}/suggestions?language=en`);
      expect(suggestions.body.data).toEqual([]);
      expect(callsTo('/suggestions')).toHaveLength(0);
    });

    it('limits questions the lesson does not answer to the number of answers', async () => {
      await setUsed(school, { unanswered: 999 });
      const [student] = school.students;

      expect((await ask(school, student, 'How far is the moon?')).status).toBe(200);
      expect(await ask(school, student, 'How big is the moon?')).toMatchObject(ORGANIZATION_LIMIT);
      expect(callsTo('/questions')).toHaveLength(1);
      expect((await monthOf(school)).limits).toEqual({ answers: 1_000, unanswered: 1_000, videos: 100 });
    });

    it('stops follow-ups at their own number, for a student and for a review', async () => {
      await setUsed(school, { videos: 99 });
      const [student] = school.students;
      const first = (await ask(school, student, 'Why green?')).body.data.question.id;
      const second = (await ask(school, student, 'Why flat?')).body.data.question.id;

      expect((await makeVideo(school, student, first)).status).toBe(200);
      expect(await makeVideo(school, student, second)).toMatchObject(ORGANIZATION_LIMIT);
      expect(await send(school.tutor, 'POST', `${coursePath(school)}/questions/${second}/review`)).toMatchObject(
        ORGANIZATION_LIMIT
      );
      expect((await makeVideo(school, student, first)).status).toBe(200);
      expect(callsTo('/follow-ups')).toHaveLength(1);
      expect((await send(student, 'GET', lessonPath(school))).body.data.left).toMatchObject({
        videos: 4,
        hasAccountVideos: false
      });
    });

    it('shares one count between an organization and its child organizations', async () => {
      const child = await addSchool(school.organizationId);
      await switchOn(child);
      await setUsed(school, { answers: 998 });

      expect((await ask(child, child.students[0])).status).toBe(200);
      expect((await ask(school, school.students[0])).status).toBe(200);
      expect(await ask(child, child.students[1])).toMatchObject(ORGANIZATION_LIMIT);
      expect(await ask(school, school.students[1])).toMatchObject(ORGANIZATION_LIMIT);
      expect(await monthOf(child)).toEqual(await monthOf(school));
      expect((await send(child.students[0], 'GET', lessonPath(child))).body.data.left.answers).toBe(39);
    });

    it('gives a use back to the account when the service fails for a child organization', async () => {
      const child = await addSchool(school.organizationId);
      await switchOn(child);
      service.fails = true;
      await ask(child, child.students[0]);

      expect((await monthOf(school)).used).toEqual({ answers: 0, unanswered: 0, videos: 0 });
    });

    it('takes the lower of the plan and the environment', async () => {
      vi.stubEnv('LESSON_VIDEO_ORGANIZATION_MONTHLY_ANSWERS', '9000');
      vi.stubEnv('LESSON_VIDEO_ORGANIZATION_MONTHLY_UNANSWERED', '7');
      vi.stubEnv('LESSON_VIDEO_ORGANIZATION_MONTHLY_FOLLOW_UPS', '3');

      expect((await monthOf(school)).limits).toEqual({ answers: 1_000, unanswered: 7, videos: 3 });
    });

    it('adds an override to the plan', async () => {
      await insertOrgEntitlementOverride({
        orgId: school.organizationId,
        limitKey: 'lessonVideoAnswers',
        amount: 5_000,
        expiresAt: null,
        note: 'dig deeper test'
      });

      expect((await monthOf(school)).limits).toEqual({ answers: 6_000, unanswered: 6_000, videos: 100 });
    });

    it('takes no new question after a downgrade, and keeps what students have', async () => {
      const [student, classmate] = school.students;
      const withVideo = (await ask(school, student, 'Why green?')).body.data.question.id;
      const withoutVideo = (await ask(school, student, 'Why flat?')).body.data.question.id;
      await makeVideo(school, student, withVideo);
      await setPlan(school.organizationId, 'STARTER');
      service.calls = [];

      expect(await ask(school, classmate)).toMatchObject(NOT_AVAILABLE);
      expect(await makeVideo(school, student, withoutVideo)).toMatchObject(NOT_AVAILABLE);
      expect(await send(student, 'GET', `${lessonPath(school)}/suggestions?language=en`)).toMatchObject(NOT_AVAILABLE);
      expect(service.calls).toHaveLength(0);

      const state = (await send(student, 'GET', lessonPath(school))).body.data;
      expect(state.canAsk).toBe(false);
      expect(state.questions).toHaveLength(2);
      expect((await makeVideo(school, student, withVideo)).status).toBe(200);
      expect(callsTo('/follow-ups')).toHaveLength(0);
      expect(await monthOf(school)).toMatchObject({ isIncluded: false, limits: { answers: 0, videos: 0 } });
    });

    it('has no plans on a self-hosted instance, only the environment', async () => {
      await setPlan(school.organizationId, 'STARTER');
      env.PUBLIC_IS_SELFHOSTED = 'true';
      vi.stubEnv('LESSON_VIDEO_ORGANIZATION_MONTHLY_FOLLOW_UPS', '3');

      expect((await ask(school, school.students[0])).status).toBe(200);
      expect(await monthOf(school)).toMatchObject({
        isIncluded: true,
        limits: { answers: 4_000, unanswered: 4_000, videos: 3 }
      });
    });
  });
});

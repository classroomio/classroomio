import * as schema from '@db/schema';
import { and, db, desc, eq, isNotNull, isNull, lt, ne, or, sql, type DbOrTxClient } from '@db/drizzle';
import type {
  TLessonVideoFollowUp,
  TLessonVideoQuestion,
  TNewLessonVideoFollowUp,
  TNewLessonVideoQuestion
} from '@db/types';

const question = schema.lessonVideoQuestion;
const followUp = schema.lessonVideoFollowUp;
const setting = schema.lessonVideoQuestionSetting;

const MAX_OWN_QUESTIONS = 100;
const MAX_COURSE_QUESTIONS = 300;

export async function areLessonVideoQuestionsEnabled(courseId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  const [row] = await dbClient
    .select({ enabled: setting.enabled })
    .from(setting)
    .where(eq(setting.courseId, courseId))
    .limit(1);

  return row?.enabled ?? false;
}

export async function setLessonVideoQuestionsEnabled(
  courseId: string,
  enabled: boolean,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const updatedAt = new Date().toISOString();
  const [row] = await dbClient
    .insert(setting)
    .values({ courseId, enabled, updatedAt })
    .onConflictDoUpdate({ target: setting.courseId, set: { enabled, updatedAt } })
    .returning({ enabled: setting.enabled });

  return row?.enabled ?? false;
}

export interface OwnLessonVideoQuestion {
  question: TLessonVideoQuestion;
  followUp: TLessonVideoFollowUp | null;
}

/** Matches rows about one media library video, or about the lesson's own video when `assetId` is null. */
function isAbout(column: typeof question.assetId | typeof followUp.assetId, assetId: string | null) {
  return assetId ? eq(column, assetId) : isNull(column);
}

export async function listOwnLessonVideoQuestions(
  input: { lessonId: string; assetId: string | null; profileId: string; language: string },
  dbClient: DbOrTxClient = db
): Promise<OwnLessonVideoQuestion[]> {
  return dbClient
    .select({ question, followUp })
    .from(question)
    .leftJoin(followUp, eq(followUp.id, question.followUpId))
    .where(
      and(
        eq(question.lessonId, input.lessonId),
        isAbout(question.assetId, input.assetId),
        eq(question.profileId, input.profileId),
        eq(question.language, input.language)
      )
    )
    .orderBy(desc(question.createdAt))
    .limit(MAX_OWN_QUESTIONS);
}

export async function findOwnLessonVideoQuestion(
  input: { lessonId: string; profileId: string; serviceVideoId: string; questionKey: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoQuestion | null> {
  const [row] = await dbClient
    .select()
    .from(question)
    .where(
      and(
        eq(question.lessonId, input.lessonId),
        eq(question.profileId, input.profileId),
        eq(question.serviceVideoId, input.serviceVideoId),
        eq(question.questionKey, input.questionKey)
      )
    )
    .limit(1);

  return row ?? null;
}

/** A question by id inside one course. Pass `owner` to read it only for the student who asked it in that lesson. */
export async function getLessonVideoQuestion(
  input: { questionId: string; courseId: string; owner?: { lessonId: string; profileId: string } },
  dbClient: DbOrTxClient = db
): Promise<OwnLessonVideoQuestion | null> {
  const [row] = await dbClient
    .select({ question, followUp })
    .from(question)
    .leftJoin(followUp, eq(followUp.id, question.followUpId))
    .where(
      and(
        eq(question.id, input.questionId),
        eq(question.courseId, input.courseId),
        input.owner ? eq(question.lessonId, input.owner.lessonId) : undefined,
        input.owner ? eq(question.profileId, input.owner.profileId) : undefined
      )
    )
    .limit(1);

  return row ?? null;
}

/** Saves a question, or returns null when the same student already has it for the same video. */
export async function createLessonVideoQuestion(
  values: TNewLessonVideoQuestion,
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoQuestion | null> {
  const [row] = await dbClient.insert(question).values(values).onConflictDoNothing().returning();

  return row ?? null;
}

/** Marks a question's follow-up as being made. Returns false when it has one or one is being made. */
export async function claimLessonVideoFollowUp(
  input: { questionId: string; staleBefore: string },
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const rows = await dbClient
    .update(question)
    .set({ followUpStartedAt: new Date().toISOString() })
    .where(
      and(
        eq(question.id, input.questionId),
        isNull(question.followUpId),
        or(isNull(question.followUpStartedAt), lt(question.followUpStartedAt, input.staleBefore))
      )
    )
    .returning({ id: question.id });

  return rows.length > 0;
}

export async function releaseLessonVideoFollowUp(questionId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.update(question).set({ followUpStartedAt: null }).where(eq(question.id, questionId));
}

/** Saves a finished follow-up and links the question to it. The same video is stored once per lesson. */
export async function saveLessonVideoFollowUp(
  input: { questionId: string; followUp: TNewLessonVideoFollowUp },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoFollowUp> {
  return dbClient.transaction(async (tx) => {
    const [row] = await tx
      .insert(followUp)
      .values(input.followUp)
      .onConflictDoUpdate({
        target: [followUp.lessonId, followUp.serviceVideoId],
        set: { durationMs: input.followUp.durationMs }
      })
      .returning();

    if (!row) throw new Error('Failed to save the lesson video follow-up');

    await tx
      .update(question)
      .set({ followUpId: row.id, followUpStartedAt: null })
      .where(eq(question.id, input.questionId));

    return row;
  });
}

export async function listAddedLessonVideoFollowUps(
  input: { lessonId: string; assetId: string | null; language: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoFollowUp[]> {
  return dbClient
    .select()
    .from(followUp)
    .where(
      and(
        eq(followUp.lessonId, input.lessonId),
        isAbout(followUp.assetId, input.assetId),
        eq(followUp.language, input.language),
        isNotNull(followUp.addedAt)
      )
    )
    .orderBy(followUp.addedAt);
}

export async function getAddedLessonVideoFollowUp(
  input: { followUpId: string; lessonId: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoFollowUp | null> {
  const [row] = await dbClient
    .select()
    .from(followUp)
    .where(and(eq(followUp.id, input.followUpId), eq(followUp.lessonId, input.lessonId), isNotNull(followUp.addedAt)))
    .limit(1);

  return row ?? null;
}

/** Adds a follow-up to its lesson under a title, or takes it out when `added` is null. */
export async function setLessonVideoFollowUpAdded(
  input: { followUpId: string; courseId: string; added: { title: string; profileId: string } | null },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoFollowUp | null> {
  const set = input.added
    ? { title: input.added.title, addedAt: new Date().toISOString(), addedByProfileId: input.added.profileId }
    : { title: null, addedAt: null, addedByProfileId: null };
  const [row] = await dbClient
    .update(followUp)
    .set(set)
    .where(and(eq(followUp.id, input.followUpId), eq(followUp.courseId, input.courseId)))
    .returning();

  return row ?? null;
}

export interface CourseLessonVideoQuestion {
  id: string;
  lessonId: string;
  lessonTitle: string;
  question: string;
  outcome: TLessonVideoQuestion['outcome'];
  sceneIndex: number;
  students: number;
  followUpId: string | null;
  canExplain: boolean;
  isAdded: boolean;
}

/** What students of a course asked, one row per question with the number of students and nothing about who they are. */
export async function listCourseLessonVideoQuestions(
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<CourseLessonVideoQuestion[]> {
  const first = <T>(column: unknown) =>
    sql<T>`(array_agg(${column} ORDER BY (${followUp.addedAt} IS NULL), (${question.followUpId} IS NULL), (NOT ${question.canExplain}), ${question.id}))[1]`;
  const students = sql<number>`count(DISTINCT ${question.profileId})::int`;

  return dbClient
    .select({
      id: first<string>(question.id),
      lessonId: question.lessonId,
      lessonTitle: schema.lesson.title,
      question: first<string>(question.question),
      outcome: question.outcome,
      sceneIndex: first<number>(question.sceneIndex),
      students,
      followUpId: first<string | null>(question.followUpId),
      canExplain: first<boolean>(question.canExplain),
      isAdded: sql<boolean>`COALESCE(bool_or(${followUp.addedAt} IS NOT NULL), false)`
    })
    .from(question)
    .innerJoin(schema.lesson, eq(schema.lesson.id, question.lessonId))
    .leftJoin(followUp, eq(followUp.id, question.followUpId))
    .where(and(eq(question.courseId, courseId), ne(question.outcome, 'off_topic')))
    .groupBy(
      question.lessonId,
      question.assetId,
      schema.lesson.title,
      question.language,
      question.questionKey,
      question.outcome
    )
    .orderBy(desc(students), schema.lesson.title, question.questionKey)
    .limit(MAX_COURSE_QUESTIONS);
}

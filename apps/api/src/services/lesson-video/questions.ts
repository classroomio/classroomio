import { setTimeout } from 'node:timers/promises';

import { db } from '@cio/db/drizzle';
import {
  areLessonVideoQuestionsEnabled,
  claimLessonVideoFollowUp,
  claimLessonVideoQuestion,
  createLessonVideoQuestion,
  findOwnLessonVideoQuestion,
  getAddedLessonVideoFollowUp,
  getLessonVideoQuestion,
  getLessonVideoQuestionUsage,
  giveBackLessonVideoQuestionUses,
  isLessonVideoQuestionClaimed,
  listAddedLessonVideoFollowUps,
  listCourseLessonVideoQuestions,
  listOwnLessonVideoQuestions,
  releaseLessonVideoFollowUp,
  releaseLessonVideoQuestion,
  saveLessonVideoFollowUp,
  setLessonVideoFollowUpAdded,
  setLessonVideoQuestionsEnabled,
  takeLessonVideoQuestionUses,
  type LessonVideoQuestionKey,
  type LessonVideoQuestionLimitReached,
  type LessonVideoQuestionUsageKey,
  type LessonVideoQuestionUse,
  type OwnLessonVideoQuestion
} from '@cio/db/queries/lesson-video-question';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import { listLessonBlockRows } from '@cio/db/queries/block/placement';
import { getLatestLessonVideoRef } from '@cio/db/queries/lesson-video-ref';
import type { TLessonVideoFollowUp, TLessonVideoQuestion, TLessonVideoRef } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import type { TLessonVideoQuestionBody } from '@cio/utils/validation/lesson-video';

import { blockAssetId, LESSON_VIDEO_BLOCK_TYPE } from './blocks';
import {
  getLessonVideoStudentLimits,
  LESSON_VIDEO_FOLLOW_UP_TIMEOUT_MS,
  LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS,
  requireLessonVideoService,
  type LessonVideoQuestionLimits
} from './config';
import { getAccountQuestionLimits } from './question-limits';
import {
  answerQuestion,
  createFollowUp,
  createPlayback,
  suggestQuestions,
  type ServicePlayback,
  type ServiceSceneQuestions
} from './service-client';

const ANSWER_CHECK_INTERVAL_MS = 250;

interface LessonScope {
  organizationId: string;
  courseId: string;
  lessonId: string;
  /** The media library video in the lesson, or null for the lesson's own video. */
  assetId: string | null;
}

interface StudentScope extends LessonScope {
  profileId: string;
  language: string;
}

export interface LessonVideoQuestionView {
  id: string;
  question: string;
  outcome: TLessonVideoQuestion['outcome'];
  answer: string | null;
  isPartial: boolean;
  quote: string | null;
  /** False when a follow-up video could only repeat the answer. */
  canExplain: boolean;
  sceneIndex: number;
  positionMs: number;
  hasVideo: boolean;
  /** True once the teacher has checked the follow-up and shows it to everyone. */
  isChecked: boolean;
}

export interface LessonVideoQuestionsLeft {
  answers: number;
  videos: number;
  videoLimit: number;
  /** False when the account's follow-up videos are used up, whatever the student has left. */
  hasAccountVideos: boolean;
  resetsAt: string;
}

export interface LessonVideoQuestionState {
  /** True for a student of a course that has questions switched on and in its plan, in a lesson with a published video. */
  canAsk: boolean;
  left: LessonVideoQuestionsLeft;
  questions: LessonVideoQuestionView[];
  added: { id: string; title: string; durationMs: number }[];
}

export interface LessonVideoFollowUpPlayback {
  playerOrigin: string;
  playback: ServicePlayback;
}

function questionKeyOf(question: string): string {
  return question
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\s?.!…？。！]+$/u, '')
    .trim();
}

function currentPeriod(now = new Date()): { periodStart: string; resetsAt: string } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  return { periodStart: start.toISOString().slice(0, 10), resetsAt: next.toISOString() };
}

function toQuestionView({ question, followUp }: OwnLessonVideoQuestion): LessonVideoQuestionView {
  return {
    id: question.id,
    question: question.question,
    outcome: question.outcome,
    answer: question.answer,
    isPartial: question.isPartial,
    quote: question.quote,
    canExplain: question.canExplain,
    sceneIndex: question.sceneIndex,
    positionMs: question.positionMs,
    hasVideo: followUp !== null,
    isChecked: Boolean(followUp?.addedAt)
  };
}

async function questionsLeft({
  organizationId,
  profileId
}: {
  organizationId: string;
  profileId: string;
}): Promise<LessonVideoQuestionsLeft> {
  const { periodStart, resetsAt } = currentPeriod();
  const month = await getQuestionMonth(organizationId);
  const limits = getLessonVideoStudentLimits();
  const used = await getLessonVideoQuestionUsage({
    organizationId,
    accountRootId: organizationId,
    profileId,
    periodStart
  });

  return {
    answers: Math.max(0, limits.answers - used.answers),
    videos: Math.max(0, limits.videos - used.videos),
    videoLimit: limits.videos,
    hasAccountVideos: month.used.videos < month.limits.videos,
    resetsAt
  };
}

function toLimitError({ scope, use }: LessonVideoQuestionLimitReached): AppError {
  const studentCode =
    use === 'unanswered' ? ErrorCodes.LESSON_VIDEO_UNANSWERED_LIMIT : ErrorCodes.LESSON_VIDEO_QUESTION_LIMIT;
  const code = scope === 'student' ? studentCode : ErrorCodes.LESSON_VIDEO_QUESTION_ORGANIZATION_LIMIT;

  return new AppError('The monthly limit is used up', code, 429);
}

function notIncludedError(): AppError {
  return new AppError('Dig deeper is not available right now', ErrorCodes.LESSON_VIDEO_QUESTIONS_OFF, 403);
}

/**
 * Runs a paid call after counting every use it may have against the monthly limits. Throws 403 when the plan has no
 * Dig deeper and 429 when a limit is used up, and gives all of them back when the call fails. The call itself gives
 * back the ones it did not spend.
 */
async function withinLimit<T>(
  who: { organizationId: string; profileId: string | null },
  uses: LessonVideoQuestionUse[],
  call: (key: LessonVideoQuestionUsageKey) => Promise<T>
): Promise<T> {
  const { periodStart } = currentPeriod();
  const account = await getAccountQuestionLimits(who.organizationId);
  if (!account.isIncluded) throw notIncludedError();

  const student = getLessonVideoStudentLimits();
  const { organizationId, profileId } = who;
  const key: LessonVideoQuestionUsageKey = {
    organizationId,
    accountRootId: account.accountRootId,
    profileId,
    periodStart
  };
  const reached = await takeLessonVideoQuestionUses(key, uses, {
    answers: { student: student.answers, organization: account.limits.answers },
    unanswered: { student: student.unanswered, organization: account.limits.unanswered },
    videos: { student: student.videos, organization: account.limits.videos }
  });
  if (reached) throw toLimitError(reached);

  try {
    return await call(key);
  } catch (error) {
    await giveBackLessonVideoQuestionUses(key, uses);

    throw error;
  }
}

/** The id the service files the video under. */
function ownerOf({ lessonId, assetId }: Pick<LessonScope, 'lessonId' | 'assetId'>): string {
  return assetId ?? lessonId;
}

function getPublishedVideo(scope: LessonScope & { language: string }): Promise<TLessonVideoRef | null> {
  return getLatestLessonVideoRef({
    organizationId: scope.organizationId,
    lessonId: ownerOf(scope),
    language: scope.language,
    status: 'published'
  });
}

async function requireQuestionsEnabled(courseId: string): Promise<void> {
  const isEnabled = await areLessonVideoQuestionsEnabled(courseId);
  if (!isEnabled) {
    throw new AppError('Questions are switched off in this course', ErrorCodes.LESSON_VIDEO_QUESTIONS_OFF, 403);
  }
}

async function requireVideoInLesson({ lessonId, assetId }: LessonScope): Promise<void> {
  if (!assetId) return;

  const rows = await listLessonBlockRows(lessonId);
  const isShown = rows.some(
    ({ block }) => block.type === LESSON_VIDEO_BLOCK_TYPE && blockAssetId(block.data) === assetId
  );
  if (!isShown) throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
}

async function requirePublishedVideo(scope: LessonScope & { language: string }): Promise<TLessonVideoRef> {
  await requireVideoInLesson(scope);

  const video = await getPublishedVideo(scope);
  if (!video) throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);

  return video;
}

async function requireAskableVideo(scope: StudentScope): Promise<TLessonVideoRef> {
  await requireQuestionsEnabled(scope.courseId);

  return requirePublishedVideo(scope);
}

/** What a member sees under the lesson video. A student sees none of it while that video is unpublished. */
export async function getLessonVideoQuestionState(
  scope: StudentScope & { isStudent: boolean }
): Promise<LessonVideoQuestionState> {
  requireLessonVideoService();

  await requireVideoInLesson(scope);

  const isEnabled = await areLessonVideoQuestionsEnabled(scope.courseId);
  const video = await getPublishedVideo(scope);
  const isOpen = video !== null || !scope.isStudent;
  const isAskable = scope.isStudent && isEnabled && video !== null;
  const canAsk = isAskable && (await getAccountQuestionLimits(scope.organizationId)).isIncluded;
  const left = await questionsLeft(scope);
  const questions = isEnabled && isOpen ? await listOwnLessonVideoQuestions(scope) : [];
  const added = isOpen ? await listAddedLessonVideoFollowUps(scope) : [];

  return {
    canAsk,
    left,
    questions: questions.map(toQuestionView),
    added: added.map(({ id, title, durationMs }) => ({ id, title: title ?? '', durationMs }))
  };
}

export async function getLessonVideoSuggestions(scope: StudentScope): Promise<ServiceSceneQuestions[]> {
  const config = requireLessonVideoService();
  const video = await requireAskableVideo(scope);
  const { isIncluded, used, limits } = await getQuestionMonth(scope.organizationId);
  if (!isIncluded) throw notIncludedError();
  if (used.answers >= limits.answers || used.unanswered >= limits.unanswered) return [];

  const { scenes } = await suggestQuestions(config, {
    videoId: video.serviceVideoId,
    organizationId: scope.organizationId,
    lessonId: ownerOf(scope)
  });

  return scenes;
}

/** Waits for the answer another request is getting for the same question. Throws a 503 when it ends without one. */
async function waitForAnswer(key: LessonVideoQuestionKey): Promise<TLessonVideoQuestion> {
  const deadline = Date.now() + 2 * LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS;
  let isBeingAnswered = true;

  while (isBeingAnswered && Date.now() < deadline) {
    await setTimeout(ANSWER_CHECK_INTERVAL_MS);
    isBeingAnswered = await isLessonVideoQuestionClaimed(key);
    const saved = await findOwnLessonVideoQuestion(key);
    if (saved) return saved;
  }

  throw new AppError('The question could not be answered', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 503);
}

/** Runs `answer` for a question that has no saved answer, and never twice at once for the same question. */
async function answerOnce(
  key: LessonVideoQuestionKey,
  answer: () => Promise<TLessonVideoQuestion>
): Promise<TLessonVideoQuestion> {
  const staleBefore = new Date(Date.now() - 2 * LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS).toISOString();
  const claimedAt = await claimLessonVideoQuestion(key, staleBefore);
  if (!claimedAt) return waitForAnswer(key);

  try {
    const saved = await findOwnLessonVideoQuestion(key);

    return saved ?? (await answer());
  } finally {
    await releaseLessonVideoQuestion(key, claimedAt);
  }
}

/** Answers a student's question. Asking the same question again about the same video returns the saved answer, at the position it was asked from this time. */
export async function askLessonVideoQuestion(
  scope: StudentScope,
  body: Omit<TLessonVideoQuestionBody, 'language' | 'assetId'>
): Promise<{ question: LessonVideoQuestionView; left: LessonVideoQuestionsLeft }> {
  const config = requireLessonVideoService();
  const video = await requireAskableVideo(scope);
  const key = {
    lessonId: scope.lessonId,
    profileId: scope.profileId,
    serviceVideoId: video.serviceVideoId,
    questionKey: questionKeyOf(body.question)
  };
  const answerAndSave = async (usageKey: LessonVideoQuestionUsageKey) => {
    const answer = await answerQuestion(
      config,
      { videoId: video.serviceVideoId, organizationId: scope.organizationId, lessonId: ownerOf(scope) },
      { question: body.question, sceneIndex: body.sceneIndex, segmentIndex: body.segmentIndex }
    );

    const unspent = answer.outcome === 'answered' ? 'unanswered' : 'answers';
    const created = await db.transaction(async (tx) => {
      await giveBackLessonVideoQuestionUses(usageKey, [unspent], tx);

      return createLessonVideoQuestion(
        {
          ...key,
          organizationId: scope.organizationId,
          courseId: scope.courseId,
          assetId: scope.assetId,
          language: scope.language,
          question: body.question,
          outcome: answer.outcome,
          answerId: answer.answerId,
          answer: answer.answer,
          isPartial: answer.isPartial,
          quote: answer.quote,
          canExplain: answer.canExplain,
          sceneIndex: body.sceneIndex,
          positionMs: body.positionMs
        },
        tx
      );
    });
    const saved = created ?? (await findOwnLessonVideoQuestion(key));
    if (!saved) throw new AppError('Question not found', ErrorCodes.LESSON_VIDEO_QUESTION_NOT_FOUND, 404);

    return saved;
  };
  const answerWithinLimit = () => withinLimit(scope, ['answers', 'unanswered'], answerAndSave);

  const existing = await findOwnLessonVideoQuestion(key);
  const saved = existing ?? (await answerOnce(key, answerWithinLimit));
  const own = await getLessonVideoQuestion({ questionId: saved.id, courseId: scope.courseId, owner: scope });
  const left = await questionsLeft(scope);
  const view = toQuestionView(own ?? { question: saved, followUp: null });

  return { question: { ...view, sceneIndex: body.sceneIndex, positionMs: body.positionMs }, left };
}

async function playFollowUp(followUp: TLessonVideoFollowUp): Promise<LessonVideoFollowUpPlayback> {
  const config = requireLessonVideoService();
  const playback = await createPlayback(config, {
    videoId: followUp.serviceVideoId,
    organizationId: followUp.organizationId,
    lessonId: ownerOf(followUp),
    viewer: 'student'
  });

  return { playerOrigin: config.playerOrigin, playback };
}

/** Makes the follow-up video of an answered question and counts it for `profileId`, or the account alone. */
async function makeFollowUp(
  question: TLessonVideoQuestion,
  profileId: string | null
): Promise<{ followUp: TLessonVideoFollowUp; played: LessonVideoFollowUpPlayback }> {
  const config = requireLessonVideoService();

  if (question.outcome !== 'answered' || !question.canExplain) {
    throw new AppError('This question has no answer to explain', ErrorCodes.LESSON_VIDEO_QUESTION_NOT_FOUND, 404);
  }

  const staleBefore = new Date(Date.now() - 2 * LESSON_VIDEO_FOLLOW_UP_TIMEOUT_MS).toISOString();
  const isClaimed = await claimLessonVideoFollowUp({ questionId: question.id, staleBefore });
  if (!isClaimed) {
    throw new AppError('This follow-up is already being made', ErrorCodes.LESSON_VIDEO_FOLLOW_UP_IN_PROGRESS, 409);
  }

  const { organizationId, courseId, lessonId, assetId, language } = question;

  try {
    const make = async () => {
      const made = await createFollowUp(
        config,
        { videoId: question.serviceVideoId, organizationId, lessonId: ownerOf(question) },
        question.answerId
      );
      const followUp = await saveLessonVideoFollowUp({
        questionId: question.id,
        followUp: {
          organizationId,
          courseId,
          lessonId,
          assetId,
          language,
          serviceVideoId: made.videoId,
          durationMs: made.durationMs
        }
      });

      return { followUp, played: { playerOrigin: config.playerOrigin, playback: made.playback } };
    };

    return await withinLimit({ organizationId, profileId }, ['videos'], make);
  } catch (error) {
    await releaseLessonVideoFollowUp(question.id);

    throw error;
  }
}

/** Plays the follow-up of a student's own question and makes it first when there is none. Reopening one is free, and refused like asking while questions are switched off or the lesson video is unpublished. */
export async function openOwnLessonVideoFollowUp(
  scope: Omit<StudentScope, 'language' | 'assetId'>,
  questionId: string
): Promise<LessonVideoFollowUpPlayback & { left: LessonVideoQuestionsLeft }> {
  requireLessonVideoService();

  await requireQuestionsEnabled(scope.courseId);

  const own = await getLessonVideoQuestion({ questionId, courseId: scope.courseId, owner: scope });
  if (!own) throw new AppError('Question not found', ErrorCodes.LESSON_VIDEO_QUESTION_NOT_FOUND, 404);

  await requirePublishedVideo({ ...scope, assetId: own.question.assetId, language: own.question.language });

  const played = own.followUp
    ? await playFollowUp(own.followUp)
    : (await makeFollowUp(own.question, scope.profileId)).played;
  const left = await questionsLeft(scope);

  return { ...played, left };
}

/** Plays a follow-up the teacher added. For a student it closes with the lesson video it belongs to. */
export async function openAddedLessonVideoFollowUp(
  scope: Omit<LessonScope, 'assetId'> & { isStudent: boolean },
  followUpId: string
): Promise<LessonVideoFollowUpPlayback> {
  requireLessonVideoService();

  const followUp = await getAddedLessonVideoFollowUp({ followUpId, lessonId: scope.lessonId });
  if (!followUp) throw new AppError('Follow-up not found', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);

  const { assetId, language } = followUp;
  if (scope.isStudent) await requirePublishedVideo({ ...scope, assetId, language });

  return playFollowUp(followUp);
}

/** What the account has used of Dig deeper this month, for the course team. */
export interface LessonVideoQuestionMonth {
  isIncluded: boolean;
  used: LessonVideoQuestionLimits;
  limits: LessonVideoQuestionLimits;
  resetsAt: string;
}

async function getQuestionMonth(organizationId: string): Promise<LessonVideoQuestionMonth> {
  const { accountRootId, isIncluded, limits } = await getAccountQuestionLimits(organizationId);
  const { periodStart, resetsAt } = currentPeriod();
  const used = await getLessonVideoQuestionUsage({ organizationId, accountRootId, profileId: null, periodStart });

  return { isIncluded, used, limits, resetsAt };
}

export async function getCourseLessonVideoQuestions(courseId: string) {
  requireLessonVideoService();

  const organizationId = await getOrgIdByCourseId(courseId);
  if (!organizationId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  const enabled = await areLessonVideoQuestionsEnabled(courseId);
  const questions = await listCourseLessonVideoQuestions(courseId);
  const month = await getQuestionMonth(organizationId);

  return { enabled, questions, month };
}

export async function switchLessonVideoQuestions(courseId: string, enabled: boolean): Promise<{ enabled: boolean }> {
  requireLessonVideoService();

  const saved = await setLessonVideoQuestionsEnabled(courseId, enabled);

  return { enabled: saved };
}

export interface LessonVideoFollowUpReview extends LessonVideoFollowUpPlayback {
  followUpId: string;
  answer: string | null;
  quote: string | null;
}

/** Opens a question's follow-up for the course team, on the account's limit when it has to be made first. */
export async function reviewLessonVideoFollowUp(input: {
  courseId: string;
  questionId: string;
}): Promise<LessonVideoFollowUpReview> {
  requireLessonVideoService();

  const found = await getLessonVideoQuestion(input);
  if (!found || found.question.outcome === 'off_topic') {
    throw new AppError('Question not found', ErrorCodes.LESSON_VIDEO_QUESTION_NOT_FOUND, 404);
  }

  const { question, followUp } = found;
  const { answer, quote } = question;

  if (followUp) {
    const played = await playFollowUp(followUp);

    return { ...played, followUpId: followUp.id, answer, quote };
  }

  const made = await makeFollowUp(question, null);

  return { ...made.played, followUpId: made.followUp.id, answer, quote };
}

/** Shows a checked follow-up under the lesson video for every student, or takes it away when `added` is null. */
export async function placeLessonVideoFollowUp(input: {
  courseId: string;
  followUpId: string;
  added: { title: string; profileId: string } | null;
}): Promise<{ id: string; isAdded: boolean }> {
  requireLessonVideoService();

  const followUp = await setLessonVideoFollowUpAdded(input);
  if (!followUp) throw new AppError('Follow-up not found', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);

  return { id: followUp.id, isAdded: followUp.addedAt !== null };
}

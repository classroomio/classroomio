import type { ExerciseSectionDisplayMode } from '@cio/question-types';
import { QUESTION_TIME_MIN_STUDENTS } from '@cio/utils/constants/question-time';

import { STATUS } from '$features/course/components/exercise/constants';
import { formatDuration } from './duration-utils';

export const QUESTION_TIME_COACH_MARK_KEY = 'classroomio:question-time-coach-mark-seen';

export type QuestionTimeSubmission = {
  id: string;
  statusId: number;
  gradingState: string | null;
  total: number | null;
  createdAt: string | null;
  groupmember: { profile: { id: string } } | null;
  answers: Array<{ questionId: number | string; timeSpentSeconds?: number | null }>;
};

export type QuestionTimeSummary = { timedCount: number; medianSeconds: number | null };

/**
 * True when a saved exercise checkpoint came from another tab or instance after the one this instance loaded or last
 * wrote, so this instance must not overwrite it with its older draft.
 */
export function hasNewerForeignCheckpoint(
  savedCheckpoint: { savedAt: unknown; ownerId: unknown },
  ownerId: string,
  lastWrittenSavedAt: number
): boolean {
  if (typeof savedCheckpoint.ownerId !== 'string' || savedCheckpoint.ownerId === ownerId) return false;
  if (typeof savedCheckpoint.savedAt !== 'number' || !Number.isFinite(savedCheckpoint.savedAt)) return false;

  return savedCheckpoint.savedAt > lastWrittenSavedAt;
}

/** Only questions shown one at a time are timed, so an exercise whose sections show all questions at once has none. */
export function isQuestionTimingEnabled(hasSections: boolean, sectionDisplayMode: ExerciseSectionDisplayMode): boolean {
  return !(hasSections && sectionDisplayMode === 'all_questions');
}

/** Returns the compact label for a recorded time, or undefined when there is none. */
export function questionTimeLabel(seconds: number | null | undefined): string | undefined {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return undefined;

  return formatDuration(seconds);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function submissionTimestamp(submission: QuestionTimeSubmission): number {
  const timestamp = submission.createdAt ? new Date(submission.createdAt).getTime() : Number.NaN;

  return Number.isFinite(timestamp) ? timestamp : 0;
}

function isBetterAttempt(candidate: QuestionTimeSubmission, current: QuestionTimeSubmission): boolean {
  const candidateTotal = candidate.total ?? Number.NEGATIVE_INFINITY;
  const currentTotal = current.total ?? Number.NEGATIVE_INFINITY;
  if (candidateTotal !== currentTotal) return candidateTotal > currentTotal;

  return submissionTimestamp(candidate) > submissionTimestamp(current);
}

function isGradedAttempt(submission: QuestionTimeSubmission): boolean {
  return submission.gradingState === 'completed' || submission.statusId === STATUS.GRADED;
}

/** Each student's graded attempt with the highest total, the latest one on a tie. */
export function bestGradedAttempts(submissions: QuestionTimeSubmission[]): QuestionTimeSubmission[] {
  const bestByStudent = new Map<string, QuestionTimeSubmission>();

  for (const submission of submissions) {
    if (!isGradedAttempt(submission)) continue;

    const studentKey = submission.groupmember?.profile.id || submission.id;
    const current = bestByStudent.get(studentKey);
    if (!current || isBetterAttempt(submission, current)) bestByStudent.set(studentKey, submission);
  }

  return [...bestByStudent.values()];
}

/**
 * Timed student count and median recorded seconds per question id, read from each student's best graded attempt. The
 * median is null until at least `QUESTION_TIME_MIN_STUDENTS` students have a recorded time for the question.
 */
export function summarizeQuestionTimes(submissions: QuestionTimeSubmission[]): Map<string, QuestionTimeSummary> {
  const timesByQuestionId = new Map<string, number[]>();

  for (const submission of bestGradedAttempts(submissions)) {
    for (const answer of submission.answers) {
      if (typeof answer.timeSpentSeconds !== 'number' || answer.timeSpentSeconds <= 0) continue;

      const questionId = String(answer.questionId);
      const times = timesByQuestionId.get(questionId) ?? [];
      times.push(answer.timeSpentSeconds);
      timesByQuestionId.set(questionId, times);
    }
  }

  const summaryByQuestionId = new Map<string, QuestionTimeSummary>();
  for (const [questionId, times] of timesByQuestionId) {
    const medianSeconds = times.length >= QUESTION_TIME_MIN_STUDENTS ? median(times) : null;
    summaryByQuestionId.set(questionId, { timedCount: times.length, medianSeconds });
  }

  return summaryByQuestionId;
}

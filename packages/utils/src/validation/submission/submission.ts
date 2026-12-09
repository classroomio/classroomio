import * as z from 'zod';

import { QUESTION_TIME_MAX_SECONDS } from '../../constants/question-time';
import { ZUuid } from '../shared/id';

export const ZQuestionTimeSpentSeconds = z
  .number()
  .int()
  .min(0)
  .describe(
    `Whole seconds the student spent on this question while it was on screen and the tab was visible, added up across revisits. Values above ${QUESTION_TIME_MAX_SECONDS} are stored as ${QUESTION_TIME_MAX_SECONDS} and 0 as no time. Analytics only: it never affects grading, completion or certificates.`
  );

export const ZSubmissionGradingState = z.enum(['queued', 'processing', 'awaiting_manual', 'completed', 'failed']);
export type TSubmissionGradingState = z.infer<typeof ZSubmissionGradingState>;

export const ZSubmissionOverallStatus = z.enum(['auto_graded', 'manual_required', 'hybrid']);
export type TSubmissionOverallStatus = z.infer<typeof ZSubmissionOverallStatus>;

export const ZSubmissionGetParam = z.object({
  submissionId: ZUuid
});
export type TSubmissionGetParam = z.infer<typeof ZSubmissionGetParam>;

export const ZSubmissionUpdate = z.object({
  statusId: z.number().int().optional(),
  gradingState: ZSubmissionGradingState.optional(),
  total: z.number().int().min(0).optional(),
  feedback: z.string().optional(),
  reviewerId: z.number().int().optional()
});
export type TSubmissionUpdate = z.infer<typeof ZSubmissionUpdate>;

export const ZSubmissionAnswerUpdate = z.object({
  questionId: z.number().int(),
  optionId: z.number().int().optional(),
  answer: z.string().optional(),
  points: z.number().int().min(0).optional()
});
export type TSubmissionAnswerUpdate = z.infer<typeof ZSubmissionAnswerUpdate>;

/** Batch update for grading: all answer points + submission total/feedback in one request */
export const ZSubmissionGradeItem = z.object({
  questionId: z.number().int(),
  points: z.number().int().min(0)
});
export type TSubmissionGradeItem = z.infer<typeof ZSubmissionGradeItem>;

export const ZSubmissionGradesUpdate = z.object({
  answers: z.array(ZSubmissionGradeItem),
  total: z.number().int().min(0),
  feedback: z.string().optional(),
  statusId: z.number().int().min(1).max(3).optional()
});
export type TSubmissionGradesUpdate = z.infer<typeof ZSubmissionGradesUpdate>;

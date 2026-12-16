import * as z from 'zod';

import {
  INTEGRITY_REFERENCE_TEXT_MAX_LENGTH,
  INTEGRITY_REVIEW_NOTE_MAX_LENGTH,
  ZIntegrityCorpusScope,
  ZIntegrityReviewStatus,
  ZIntegrityStudentVisibility
} from '../integrity/integrity';
import { ZPublicApiCourseSubmissionParam } from './course-submission';

const hasAnyField = (data: Record<string, unknown>) => Object.keys(data).length > 0;

export const ZPublicApiUpdateOriginalitySettings = z
  .object({
    enabled: z.boolean().optional().describe('Turns Originality checks on or off for the whole organization'),
    defaultOn: z.boolean().optional().describe('Whether exercises without their own setting are checked'),
    studentVisibility: ZIntegrityStudentVisibility.optional().describe(
      'What students see of their own report unless an exercise overrides it'
    ),
    corpusScope: ZIntegrityCorpusScope.optional().describe(
      'exercise_lineage compares with the same exercise and its copies in other course runs; org adds every exercise'
    ),
    indexSubmissions: z
      .boolean()
      .optional()
      .describe('Whether checked submissions are kept so later submissions are compared with them'),
    retentionMonths: z
      .number()
      .int()
      .min(1)
      .max(120)
      .optional()
      .describe('Months a kept submission stays comparable, from 1 to 120'),
    minMatchWords: z
      .number()
      .int()
      .min(5)
      .max(200)
      .optional()
      .describe('Shortest matching passage, in words, that counts toward the score (5 to 200)'),
    excludeQuotes: z.boolean().optional().describe('Leave quoted passages out of the score'),
    excludeBibliography: z.boolean().optional().describe('Leave a references or bibliography section out of the score'),
    paraphraseEnabled: z
      .boolean()
      .optional()
      .describe('Also find reworded passages, including passages translated from another language'),
    webSourcesEnabled: z
      .boolean()
      .optional()
      .describe('Also compare with public web pages; each web search is billed in AI credits'),
    processEvidenceEnabled: z
      .boolean()
      .optional()
      .describe('Let exercises that opt in record how students write their essay answers')
  })
  .strict()
  .refine(hasAnyField, { message: 'No fields to update' });
export type TPublicApiUpdateOriginalitySettings = z.infer<typeof ZPublicApiUpdateOriginalitySettings>;

export const ZPublicApiUpdateExerciseOriginalitySettings = z
  .object({
    enabled: z
      .boolean()
      .nullable()
      .optional()
      .describe("Check this exercise's submissions; null follows the organization's defaultOn"),
    studentVisibility: ZIntegrityStudentVisibility.nullable()
      .optional()
      .describe("What students see of their report; null follows the organization's setting"),
    indexSubmissions: z
      .boolean()
      .nullable()
      .optional()
      .describe("Keep this exercise's submissions for later comparisons; null follows the organization's setting"),
    referenceText: z
      .string()
      .max(INTEGRITY_REFERENCE_TEXT_MAX_LENGTH)
      .nullable()
      .optional()
      .describe('Text students are expected to reuse, such as a template, left out of the score; null clears it'),
    webSourcesEnabled: z
      .boolean()
      .nullable()
      .optional()
      .describe("false turns web sources off for this exercise; true or null follows the organization's setting"),
    processEvidenceEnabled: z
      .boolean()
      .optional()
      .describe('Record how students write their essay answers; needs the organization setting on too')
  })
  .strict()
  .refine(hasAnyField, { message: 'No fields to update' });
export type TPublicApiUpdateExerciseOriginalitySettings = z.infer<typeof ZPublicApiUpdateExerciseOriginalitySettings>;

export const ZPublicApiReviewSubmissionOriginality = z
  .object({
    reviewStatus: ZIntegrityReviewStatus.describe(
      'Your conclusion after reading the report; it never changes the grade'
    ),
    reviewNote: z
      .string()
      .max(INTEGRITY_REVIEW_NOTE_MAX_LENGTH)
      .nullable()
      .optional()
      .describe('Private note for the course team; omitted or null clears it')
  })
  .strict();
export type TPublicApiReviewSubmissionOriginality = z.infer<typeof ZPublicApiReviewSubmissionOriginality>;

export const ZPublicApiSubmissionOriginalitySourceParam = ZPublicApiCourseSubmissionParam.extend({
  matchId: z.string().uuid()
});
export type TPublicApiSubmissionOriginalitySourceParam = z.infer<typeof ZPublicApiSubmissionOriginalitySourceParam>;

import * as z from 'zod';

import {
  ZIntegrityCheckStatus,
  ZIntegrityCheckTrigger,
  ZIntegrityCorpusScope,
  ZIntegrityMatchType,
  ZIntegrityReviewStatus,
  ZIntegrityStudentVisibility
} from '../integrity/integrity';

// Response shapes for OpenAPI docs only; handlers don't validate against them. Timestamps are Postgres text, not strict ISO.
const timestamp = z.string();
const nullableTimestamp = z.string().nullable();

const position = z.object({
  start: z.number().int().describe('First UTF-16 code unit, inclusive'),
  end: z.number().int().describe('Last UTF-16 code unit, exclusive')
});

const flag = z.object({
  count: z.number().int(),
  positions: z.array(position).describe('At most 500 positions; count stays exact')
});

const flags = z.object({
  hiddenCharacters: flag.describe('Invisible characters such as zero-width spaces'),
  homoglyphs: flag.describe('Letters replaced with look-alikes from another alphabet'),
  spacing: flag.describe('Unusual spacing between characters')
});

export const ZPublicApiOriginalityEntitlementResponse = z.object({
  entitled: z.boolean().describe('The plan includes Originality; false means writes return UPGRADE_REQUIRED'),
  engineConfigured: z.boolean().describe('Checks can run on this instance; false means rechecks return 503')
});

export const ZPublicApiOriginalitySummaryResponse = z
  .object({
    status: ZIntegrityCheckStatus,
    similarityPercent: z.number().nullable().describe('0 to 100; null unless the check completed'),
    flagCount: z.number().int().describe('Hidden, look-alike and spacing characters found'),
    reviewStatus: ZIntegrityReviewStatus
  })
  .nullable()
  .describe('Latest Originality check of the submission; null when it was never checked');

const orgSettings = z.object({
  enabled: z.boolean(),
  defaultOn: z.boolean(),
  studentVisibility: ZIntegrityStudentVisibility,
  corpusScope: ZIntegrityCorpusScope,
  indexSubmissions: z.boolean(),
  retentionMonths: z.number().int(),
  minMatchWords: z.number().int(),
  excludeQuotes: z.boolean(),
  excludeBibliography: z.boolean()
});

export const ZPublicApiOriginalitySettingsResponse = z.object({
  entitlement: ZPublicApiOriginalityEntitlementResponse,
  settings: orgSettings.describe('Effective settings; defaults apply until an admin saves them'),
  updatedAt: nullableTimestamp
});

export const ZPublicApiExerciseOriginalitySettingsResponse = z.object({
  entitlement: ZPublicApiOriginalityEntitlementResponse,
  overrides: z
    .object({
      enabled: z.boolean().nullable(),
      studentVisibility: ZIntegrityStudentVisibility.nullable(),
      indexSubmissions: z.boolean().nullable(),
      referenceText: z.string().nullable()
    })
    .describe("The exercise's own values; null follows the organization"),
  effective: z
    .object({
      enabled: z
        .boolean()
        .describe('Submissions are checked: the organization has Originality on and so does the exercise'),
      studentVisibility: ZIntegrityStudentVisibility,
      indexSubmissions: z.boolean(),
      referenceText: z.string().nullable()
    })
    .describe('What applies to new checks of this exercise')
});

const checkDetail = z.object({
  id: z.string().uuid(),
  status: ZIntegrityCheckStatus,
  trigger: ZIntegrityCheckTrigger,
  skipReason: z.string().nullable().describe('Why a skipped check did not run'),
  errorCode: z.string().nullable().describe('Why a failed check failed'),
  similarityPercent: z.number().nullable(),
  flags: flags.nullable(),
  flagCount: z.number().int(),
  reviewStatus: ZIntegrityReviewStatus,
  reviewNote: z.string().nullable(),
  reviewedBy: z.string().uuid().nullable().describe('Profile id of the reviewer'),
  reviewedAt: nullableTimestamp,
  requestedBy: z
    .string()
    .uuid()
    .nullable()
    .describe('Profile id of who asked for a recheck; null for automatic checks'),
  queuedAt: timestamp,
  startedAt: nullableTimestamp,
  completedAt: nullableTimestamp
});

const span = z.object({
  start: z.number().int(),
  end: z.number().int(),
  sourceStart: z.number().int(),
  sourceEnd: z.number().int(),
  words: z.number().int(),
  type: ZIntegrityMatchType,
  quoted: z.boolean(),
  cited: z.boolean(),
  inBibliography: z.boolean()
});

export const ZPublicApiSubmissionOriginalityResponse = z.object({
  entitlement: ZPublicApiOriginalityEntitlementResponse,
  check: checkDetail.nullable().describe('null when the submission was never checked'),
  documents: z.array(
    z.object({
      id: z.string().uuid(),
      questionId: z.number().int(),
      sourceKind: z.enum(['answer', 'file']),
      text: z.string().describe('The checked text; every offset in the report indexes into it'),
      wordCount: z.number().int(),
      matchedWords: z.number().int().nullable(),
      similarityPercent: z.number().nullable(),
      excludedSpans: z.array(
        position.extend({ reason: z.enum(['quote', 'bibliography', 'reference', 'boilerplate']) })
      ),
      flags: flags.nullable()
    })
  ),
  matches: z.array(
    z.object({
      id: z.string().uuid().describe('Pass as matchId to read the matched source'),
      documentId: z.string().uuid(),
      sourceKind: z.enum(['submission']).describe('Where the match was found; only other submissions today'),
      matchType: ZIntegrityMatchType,
      matchedWords: z.number().int(),
      spans: z.array(span),
      source: z
        .object({
          documentId: z.string().uuid(),
          submissionId: z.string().uuid(),
          courseId: z.string().uuid().nullable(),
          courseTitle: z.string().nullable(),
          exerciseId: z.string().uuid(),
          exerciseTitle: z.string(),
          submittedAt: nullableTimestamp,
          studentName: z.string().nullable().describe('null unless canView'),
          canView: z.boolean().describe("The key creator can grade the source's course and read its text")
        })
        .nullable()
        .describe('null when the matched submission was deleted')
    })
  )
});

export const ZPublicApiSubmissionOriginalitySourceResponse = z.object({
  matchId: z.string().uuid(),
  documentId: z.string().uuid(),
  submissionId: z.string().uuid(),
  courseId: z.string().uuid().nullable(),
  courseTitle: z.string().nullable(),
  exerciseId: z.string().uuid(),
  exerciseTitle: z.string(),
  submittedAt: nullableTimestamp,
  studentName: z.string().nullable(),
  text: z.string(),
  spans: z.array(z.object({ start: z.number().int(), end: z.number().int(), type: ZIntegrityMatchType }))
});

export const ZPublicApiOriginalityRecheckResponse = z.object({
  checkId: z.string().uuid(),
  status: ZIntegrityCheckStatus,
  trigger: ZIntegrityCheckTrigger,
  queuedAt: timestamp
});

export const ZPublicApiExerciseOriginalityRecheckResponse = z.object({
  exerciseId: z.string().uuid(),
  queued: z.literal(true)
});

export const ZPublicApiOriginalityReviewResponse = z.object({
  checkId: z.string().uuid(),
  reviewStatus: ZIntegrityReviewStatus,
  reviewNote: z.string().nullable(),
  reviewedBy: z.string().uuid().nullable(),
  reviewedAt: nullableTimestamp
});

export const ZPublicApiExerciseOriginalityResponse = z.object({
  entitlement: ZPublicApiOriginalityEntitlementResponse,
  enabled: z.boolean().describe('New submissions of this exercise are checked'),
  summary: z.object({
    submissions: z.number().int(),
    checked: z.number().int().describe('Submissions with a completed check'),
    flagged: z.number().int().describe('Submissions with at least one hidden, look-alike or spacing flag'),
    averageSimilarity: z.number().nullable(),
    distribution: z.array(
      z.object({ label: z.string().describe('Score range, such as 25-49'), count: z.number().int() })
    )
  }),
  submissions: z.array(
    z.object({
      submissionId: z.string().uuid(),
      submittedAt: nullableTimestamp,
      studentName: z.string().nullable(),
      checkId: z.string().uuid().nullable(),
      status: ZIntegrityCheckStatus.nullable(),
      trigger: ZIntegrityCheckTrigger.nullable(),
      similarityPercent: z.number().nullable(),
      flagCount: z.number().int(),
      reviewStatus: ZIntegrityReviewStatus.nullable(),
      completedAt: nullableTimestamp
    })
  )
});

import * as z from 'zod';

import {
  INTEGRITY_CHECK_WEB_STATUSES,
  ZIntegrityCheckStatus,
  ZIntegrityCheckTrigger,
  ZIntegrityCorpusScope,
  ZIntegrityMatchType,
  ZIntegrityReviewStatus,
  ZIntegrityStudentVisibility
} from '../integrity/integrity';
import { INTEGRITY_MATCH_SOURCE_KINDS } from '../integrity/engine';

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
    paraphrasePercent: z
      .number()
      .nullable()
      .describe('0 to 100: share of words in reworded passages; null unless the check completed'),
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
  excludeBibliography: z.boolean(),
  paraphraseEnabled: z.boolean(),
  webSourcesEnabled: z.boolean(),
  processEvidenceEnabled: z.boolean()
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
      referenceText: z.string().nullable(),
      webSourcesEnabled: z.boolean().nullable().describe('false turns web sources off for this exercise'),
      processEvidenceEnabled: z.boolean().describe('The exercise opted in to recording how answers are written')
    })
    .describe("The exercise's own values; null follows the organization"),
  effective: z
    .object({
      enabled: z
        .boolean()
        .describe('Submissions are checked: the organization has Originality on and so does the exercise'),
      studentVisibility: ZIntegrityStudentVisibility,
      indexSubmissions: z.boolean(),
      referenceText: z.string().nullable(),
      webSourcesEnabled: z
        .boolean()
        .describe('Checks also search the public web: on for the organization and not turned off here'),
      processEvidenceEnabled: z
        .boolean()
        .describe(
          'New submissions record how answers are written: Originality and this option on for the organization, and the exercise opted in'
        )
    })
    .describe('What applies to new checks of this exercise'),
  organization: z
    .object({
      webSourcesEnabled: z.boolean(),
      processEvidenceEnabled: z.boolean()
    })
    .describe('What the organization allows: Originality is on and so is the option there')
});

const checkDetail = z.object({
  id: z.string().uuid(),
  status: ZIntegrityCheckStatus,
  trigger: ZIntegrityCheckTrigger,
  skipReason: z.string().nullable().describe('Why a skipped check did not run'),
  errorCode: z.string().nullable().describe('Why a failed check failed'),
  similarityPercent: z.number().nullable(),
  paraphrasePercent: z.number().nullable().describe('Share of checked words in reworded passages, 0 to 100'),
  webStatus: z
    .enum(INTEGRITY_CHECK_WEB_STATUSES)
    .nullable()
    .describe('Outcome of the web search; null when web sources were off or the check has not completed'),
  webQueries: z.number().int().describe('Web searches this check ran and billed in AI credits'),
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

const writingTrace = z.object({
  questionId: z.number().int(),
  documentId: z
    .string()
    .uuid()
    .nullable()
    .describe('The checked document of this answer; null when it was not checked'),
  summary: z
    .object({
      activeMs: z.number().int(),
      elapsedMs: z.number().int(),
      typedChars: z.number().int(),
      pastedChars: z.number().int(),
      deletedChars: z.number().int(),
      pasteCount: z.number().int(),
      largestPasteChars: z.number().int(),
      focusLossCount: z.number().int().describe('Times the page lost focus while the student was writing'),
      focusAwayMs: z.number().int(),
      revisionCount: z.number().int(),
      sessionCount: z.number().int(),
      finalChars: z.number().int()
    })
    .describe('Totals recorded while the student wrote; durations in milliseconds, sizes in characters'),
  pasteSpans: z.array(
    z.object({
      atMs: z.number().int().describe('When the paste happened, in milliseconds since recording started'),
      chars: z.number().int(),
      start: z
        .number()
        .int()
        .nullable()
        .describe("Where the pasted text sits in the document's text; null when edited away"),
      end: z.number().int().nullable(),
      overlapsMatch: z.boolean().describe('The pasted text overlaps a matched passage')
    })
  ),
  timeline: z
    .array(z.object({ atMs: z.number().int(), chars: z.number().int() }))
    .describe('Answer length in characters over time, in milliseconds since recording started'),
  recordedAt: timestamp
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
      flags: flags.nullable(),
      paraphraseWords: z.number().int().nullable().describe('Words in reworded passages'),
      paraphrasePercent: z.number().nullable(),
      language: z.string().nullable().describe('Detected language code of the text, such as en')
    })
  ),
  matches: z.array(
    z.object({
      id: z.string().uuid().describe('Pass as matchId to read the matched source'),
      documentId: z.string().uuid(),
      sourceKind: z
        .enum(INTEGRITY_MATCH_SOURCE_KINDS)
        .describe('submission is another submission in the organization; web is a public web page'),
      matchType: ZIntegrityMatchType,
      matchedWords: z.number().int(),
      spans: z.array(span),
      crossLanguage: z.boolean().describe('The source is written in another language than the checked text'),
      sourceLanguage: z.string().nullable().describe('Language code of the source when known'),
      web: z
        .object({ url: z.string().url(), title: z.string().nullable() })
        .nullable()
        .describe('The matched web page; null unless sourceKind is web'),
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
        .describe('null for a web match or when the matched submission was deleted')
    })
  ),
  writingTraces: z
    .array(writingTrace)
    .describe('How each essay answer was written; empty unless the exercise recorded the writing process')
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
      paraphrasePercent: z.number().nullable(),
      flagCount: z.number().int(),
      reviewStatus: ZIntegrityReviewStatus.nullable(),
      completedAt: nullableTimestamp
    })
  )
});

export const ZPublicApiExerciseOriginalityClustersResponse = z.object({
  entitlement: ZPublicApiOriginalityEntitlementResponse,
  status: z
    .enum(['ok', 'not_entitled', 'engine_not_configured', 'engine_unavailable'])
    .describe('ok when the request succeeded; otherwise why clusters is empty'),
  clusters: z.array(
    z.object({
      id: z.string().describe('Identifies the group within this response only'),
      size: z.number().int().describe('Number of submissions in the group'),
      sharedWords: z.number().int().describe('Total shared words across the group'),
      members: z.array(
        z.object({
          submissionId: z.string().uuid(),
          studentName: z.string().nullable(),
          similarityPercent: z.number().nullable(),
          paraphrasePercent: z.number().nullable(),
          reviewStatus: ZIntegrityReviewStatus.nullable()
        })
      ),
      edges: z
        .array(
          z.object({
            sourceSubmissionId: z.string().uuid(),
            targetSubmissionId: z.string().uuid(),
            sharedWords: z.number().int(),
            matchTypes: z.array(ZIntegrityMatchType)
          })
        )
        .describe('Pairs of members that share passages')
    })
  )
});

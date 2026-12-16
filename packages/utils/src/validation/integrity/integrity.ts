import * as z from 'zod';

export const INTEGRITY_STUDENT_VISIBILITY = ['hidden', 'score_only', 'full_report'] as const;
export const ZIntegrityStudentVisibility = z.enum(INTEGRITY_STUDENT_VISIBILITY);
export type TIntegrityStudentVisibility = z.infer<typeof ZIntegrityStudentVisibility>;

export const INTEGRITY_CORPUS_SCOPES = ['exercise_lineage', 'org'] as const;
export const ZIntegrityCorpusScope = z.enum(INTEGRITY_CORPUS_SCOPES);
export type TIntegrityCorpusScope = z.infer<typeof ZIntegrityCorpusScope>;

export const INTEGRITY_CHECK_STATUSES = ['queued', 'processing', 'completed', 'failed', 'skipped'] as const;
export const ZIntegrityCheckStatus = z.enum(INTEGRITY_CHECK_STATUSES);
export type TIntegrityCheckStatus = z.infer<typeof ZIntegrityCheckStatus>;

export const INTEGRITY_CHECK_TRIGGERS = ['submission', 'recheck', 'due_date', 'peer_update'] as const;
export const ZIntegrityCheckTrigger = z.enum(INTEGRITY_CHECK_TRIGGERS);
export type TIntegrityCheckTrigger = z.infer<typeof ZIntegrityCheckTrigger>;

export const INTEGRITY_REVIEW_STATUSES = ['unreviewed', 'no_concern', 'needs_follow_up', 'confirmed_concern'] as const;
export const ZIntegrityReviewStatus = z.enum(INTEGRITY_REVIEW_STATUSES);
export type TIntegrityReviewStatus = z.infer<typeof ZIntegrityReviewStatus>;

export const INTEGRITY_MATCH_TYPES = ['identical', 'minor', 'paraphrase'] as const;
export const ZIntegrityMatchType = z.enum(INTEGRITY_MATCH_TYPES);
export type TIntegrityMatchType = z.infer<typeof ZIntegrityMatchType>;

export const INTEGRITY_SKIP_REASONS = ['no_text', 'not_entitled', 'disabled', 'engine_not_configured'] as const;
export type TIntegritySkipReason = (typeof INTEGRITY_SKIP_REASONS)[number];

export const INTEGRITY_CHECK_WEB_STATUSES = ['ok', 'disabled', 'unavailable', 'error', 'insufficient_credits'] as const;
export type TIntegrityCheckWebStatus = (typeof INTEGRITY_CHECK_WEB_STATUSES)[number];

export const INTEGRITY_DEFAULT_RETENTION_MONTHS = 36;
export const INTEGRITY_DEFAULT_MIN_MATCH_WORDS = 8;
export const INTEGRITY_REFERENCE_TEXT_MAX_LENGTH = 20_000;
export const INTEGRITY_REVIEW_NOTE_MAX_LENGTH = 5_000;

export const ZIntegrityOrgSettingsUpdate = z
  .object({
    enabled: z.boolean(),
    defaultOn: z.boolean(),
    studentVisibility: ZIntegrityStudentVisibility,
    corpusScope: ZIntegrityCorpusScope,
    indexSubmissions: z.boolean(),
    retentionMonths: z.number().int().min(1).max(120),
    minMatchWords: z.number().int().min(5).max(200),
    excludeQuotes: z.boolean(),
    excludeBibliography: z.boolean(),
    paraphraseEnabled: z.boolean(),
    webSourcesEnabled: z.boolean(),
    processEvidenceEnabled: z.boolean()
  })
  .partial()
  .strict();
export type TIntegrityOrgSettingsUpdate = z.infer<typeof ZIntegrityOrgSettingsUpdate>;

export const ZIntegrityExerciseSettingsUpdate = z
  .object({
    enabled: z.boolean().nullable(),
    studentVisibility: ZIntegrityStudentVisibility.nullable(),
    indexSubmissions: z.boolean().nullable(),
    referenceText: z.string().max(INTEGRITY_REFERENCE_TEXT_MAX_LENGTH).nullable(),
    webSourcesEnabled: z.boolean().nullable(),
    processEvidenceEnabled: z.boolean()
  })
  .partial()
  .strict();
export type TIntegrityExerciseSettingsUpdate = z.infer<typeof ZIntegrityExerciseSettingsUpdate>;

export const ZIntegrityReviewUpdate = z
  .object({
    reviewStatus: ZIntegrityReviewStatus,
    reviewNote: z.string().max(INTEGRITY_REVIEW_NOTE_MAX_LENGTH).nullable().optional()
  })
  .strict();
export type TIntegrityReviewUpdate = z.infer<typeof ZIntegrityReviewUpdate>;

export const ZIntegritySubmissionParam = z.object({
  submissionId: z.string().uuid()
});
export type TIntegritySubmissionParam = z.infer<typeof ZIntegritySubmissionParam>;

export const ZIntegrityStudentReportParam = z.object({
  exerciseId: z.string().uuid(),
  submissionId: z.string().uuid()
});
export type TIntegrityStudentReportParam = z.infer<typeof ZIntegrityStudentReportParam>;

export const ZIntegrityMatchParam = z.object({
  submissionId: z.string().uuid(),
  matchId: z.string().uuid()
});
export type TIntegrityMatchParam = z.infer<typeof ZIntegrityMatchParam>;

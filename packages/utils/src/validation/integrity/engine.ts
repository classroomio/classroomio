import * as z from 'zod';

/**
 * Wire contract between ClassroomIO and the integrity engine (v1). Offsets are UTF-16 indexes into the
 * exact text sent for a document, `start` inclusive and `end` exclusive.
 */
export const INTEGRITY_ENGINE_MAX_DOCUMENTS = 20;
export const INTEGRITY_ENGINE_MAX_TEXT_LENGTH = 400_000;
export const INTEGRITY_ENGINE_MAX_REFERENCE_TEXTS = 50;

export const ZIntegrityEngineDocument = z.object({
  id: z.string().min(1),
  text: z.string().max(INTEGRITY_ENGINE_MAX_TEXT_LENGTH),
  language: z.string().optional(),
  authorKey: z.string().min(1),
  groupKey: z.string().min(1),
  corpusKeys: z.array(z.string().min(1)).max(10),
  searchKeys: z.array(z.string().min(1)).max(10),
  index: z.boolean()
});
export type TIntegrityEngineDocument = z.infer<typeof ZIntegrityEngineDocument>;

export const ZIntegrityEngineCheckRequest = z.object({
  tenantId: z.string().min(1),
  checkId: z.string().min(1),
  runId: z.string().min(1),
  documents: z.array(ZIntegrityEngineDocument).min(1).max(INTEGRITY_ENGINE_MAX_DOCUMENTS),
  exclusions: z.object({
    referenceTexts: z.array(z.string()).max(INTEGRITY_ENGINE_MAX_REFERENCE_TEXTS),
    excludeQuotes: z.boolean(),
    excludeBibliography: z.boolean(),
    minMatchWords: z.number().int().min(5).max(200)
  }),
  callback: z.object({
    url: z.string().url(),
    token: z.string().min(1)
  })
});
export type TIntegrityEngineCheckRequest = z.infer<typeof ZIntegrityEngineCheckRequest>;

export const ZIntegrityEngineCheckAccepted = z.object({
  accepted: z.literal(true),
  checkId: z.string(),
  runId: z.string()
});
export type TIntegrityEngineCheckAccepted = z.infer<typeof ZIntegrityEngineCheckAccepted>;

export const ZIntegrityPosition = z.object({
  start: z.number().int().min(0),
  end: z.number().int().min(0)
});
export type TIntegrityPosition = z.infer<typeof ZIntegrityPosition>;

const ZIntegrityFlag = z.object({
  count: z.number().int().min(0),
  positions: z.array(ZIntegrityPosition).max(500)
});

export const ZIntegrityFlags = z.object({
  hiddenCharacters: ZIntegrityFlag,
  homoglyphs: ZIntegrityFlag,
  spacing: ZIntegrityFlag
});
export type TIntegrityFlags = z.infer<typeof ZIntegrityFlags>;

export const INTEGRITY_EXCLUSION_REASONS = ['quote', 'bibliography', 'reference', 'boilerplate'] as const;

export const ZIntegrityExcludedSpan = ZIntegrityPosition.extend({
  reason: z.enum(INTEGRITY_EXCLUSION_REASONS)
});
export type TIntegrityExcludedSpan = z.infer<typeof ZIntegrityExcludedSpan>;

export const ZIntegritySpan = z.object({
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  sourceStart: z.number().int().min(0),
  sourceEnd: z.number().int().min(0),
  words: z.number().int().min(0),
  type: z.enum(['identical', 'minor', 'paraphrase']),
  quoted: z.boolean(),
  cited: z.boolean(),
  inBibliography: z.boolean()
});
export type TIntegritySpan = z.infer<typeof ZIntegritySpan>;

export const ZIntegrityDocumentResult = z.object({
  documentId: z.string(),
  wordCount: z.number().int().min(0),
  matchedWords: z.number().int().min(0),
  similarityPercent: z.number().min(0).max(100),
  excludedSpans: z.array(ZIntegrityExcludedSpan).max(500),
  flags: ZIntegrityFlags
});
export type TIntegrityDocumentResult = z.infer<typeof ZIntegrityDocumentResult>;

export const ZIntegrityEngineMatch = z.object({
  documentId: z.string(),
  sourceDocumentId: z.string(),
  matchType: z.enum(['identical', 'minor', 'paraphrase']),
  matchedWords: z.number().int().min(0),
  spans: z.array(ZIntegritySpan).max(500)
});
export type TIntegrityEngineMatch = z.infer<typeof ZIntegrityEngineMatch>;

export const ZIntegrityEngineCallback = z.object({
  checkId: z.string(),
  runId: z.string(),
  status: z.enum(['completed', 'failed']),
  engineVersion: z.string().max(64),
  errorCode: z.string().max(64).nullable(),
  result: z
    .object({
      similarityPercent: z.number().min(0).max(100),
      documents: z.array(ZIntegrityDocumentResult).max(INTEGRITY_ENGINE_MAX_DOCUMENTS),
      matches: z.array(ZIntegrityEngineMatch).max(1_000)
    })
    .nullable(),
  usage: z.object({
    webQueries: z.number().int().min(0),
    aiWords: z.number().int().min(0)
  })
});
export type TIntegrityEngineCallback = z.infer<typeof ZIntegrityEngineCallback>;

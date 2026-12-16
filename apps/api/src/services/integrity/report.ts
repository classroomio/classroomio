import { canAccessCourseSubmissions } from '@cio/db/queries/group';
import {
  getIntegrityCheckBySubmissionId,
  getIntegrityExerciseSettings,
  getIntegrityMatch,
  getIntegrityOrgSettings,
  getIntegritySourceDocuments,
  listIntegrityChecksForExercise,
  listIntegrityDocumentsBySubmission,
  listIntegrityMatchesByCheck,
  listIntegrityWritingTracesBySubmission,
  type TIntegritySourceDocument
} from '@cio/db/queries/integrity';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import { getSubmissionById } from '@cio/db/queries/submission';
import type { TIntegrityCheck, TIntegrityDocument, TIntegrityMatch, TIntegrityWritingTrace } from '@cio/db/types';
import { getIntegrityEntitlement } from '@cio/core/services/integrity/entitlement';
import { countIntegrityFlags } from '@cio/core/services/integrity/flags';
import { resolveIntegrityExercisePolicy, resolveIntegrityOrgPolicy } from '@cio/core/services/integrity/policy';

import { AppError, ErrorCodes } from '@api/utils/errors';

const SIMILARITY_BUCKETS = [
  { label: '0-9', min: 0, max: 10 },
  { label: '10-24', min: 10, max: 25 },
  { label: '25-49', min: 25, max: 50 },
  { label: '50-74', min: 50, max: 75 },
  { label: '75-100', min: 75, max: 101 }
] as const;

async function requireCourseOrgId(courseId: string): Promise<string> {
  const orgId = await getOrgIdByCourseId(courseId);
  if (!orgId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  return orgId;
}

/**
 * Loads a submission of the course, or throws 404 when it belongs to another course.
 */
export async function requireCourseSubmission(courseId: string, submissionId: string) {
  const submission = await getSubmissionById(submissionId);
  if (!submission || submission.courseId !== courseId) {
    throw new AppError('Submission not found', ErrorCodes.SUBMISSION_NOT_FOUND, 404);
  }

  return submission;
}

function spansOverlap(start: number, end: number, spans: TIntegrityMatch['spans']): boolean {
  return spans.some((span) => span.start < end && start < span.end);
}

/**
 * Writing traces of a submission's essays with each located paste marked when a match overlaps it.
 */
function buildWritingTraceReports(
  traces: TIntegrityWritingTrace[],
  documents: Pick<TIntegrityDocument, 'id' | 'questionId' | 'sourceKind'>[],
  matches: Pick<TIntegrityMatch, 'documentId' | 'spans'>[]
) {
  return traces.map((trace) => {
    const document = documents.find((item) => item.questionId === trace.questionId && item.sourceKind === 'answer');
    const documentSpans = document
      ? matches.filter((match) => match.documentId === document.id).flatMap((match) => match.spans)
      : [];
    const pasteSpans = trace.pasteSpans.map((paste) => {
      const isLocated = paste.start !== null && paste.end !== null;
      const overlapsMatch = isLocated && spansOverlap(paste.start!, paste.end!, documentSpans);

      return { ...paste, overlapsMatch };
    });

    return {
      questionId: trace.questionId,
      documentId: document?.id ?? null,
      summary: trace.summary,
      pasteSpans,
      timeline: trace.timeline,
      recordedAt: trace.createdAt
    };
  });
}

function toCheckSummary(check: TIntegrityCheck) {
  return {
    id: check.id,
    status: check.status,
    trigger: check.trigger,
    skipReason: check.skipReason,
    errorCode: check.errorCode,
    similarityPercent: check.similarityPercent,
    paraphrasePercent: check.paraphrasePercent,
    flags: check.flags,
    flagCount: countIntegrityFlags(check.flags),
    engineVersion: check.engineVersion,
    webStatus: check.webStatus,
    webQueries: check.webQueries,
    reviewStatus: check.reviewStatus,
    reviewNote: check.reviewNote,
    reviewedBy: check.reviewedBy,
    reviewedAt: check.reviewedAt,
    requestedBy: check.requestedBy,
    queuedAt: check.queuedAt,
    startedAt: check.startedAt,
    completedAt: check.completedAt
  };
}

async function buildSourceAccess(sources: TIntegritySourceDocument[], viewerProfileId: string) {
  const courseIds = [...new Set(sources.map((source) => source.courseId).filter((id): id is string => Boolean(id)))];
  const entries = await Promise.all(
    courseIds.map(async (courseId) => [courseId, await canAccessCourseSubmissions(courseId, viewerProfileId)] as const)
  );

  return new Map(entries);
}

/**
 * The Originality report of one submission for a grader: the check, the checked text with its flags and
 * excluded spans, and every match with offsets. A matched source shows the student and opens only when the
 * viewer can grade the source's course.
 */
export async function getSubmissionOriginalityReport(courseId: string, submissionId: string, viewerProfileId: string) {
  await requireCourseSubmission(courseId, submissionId);
  const orgId = await requireCourseOrgId(courseId);

  const [check, entitlement] = await Promise.all([
    getIntegrityCheckBySubmissionId(submissionId),
    getIntegrityEntitlement(orgId)
  ]);

  const traces = await listIntegrityWritingTracesBySubmission(orgId, submissionId);

  if (!check || check.orgId !== orgId) {
    const writingTraces = buildWritingTraceReports(traces, [], []);

    return { entitlement, check: null, documents: [], matches: [], writingTraces };
  }

  const [documents, matches] = await Promise.all([
    listIntegrityDocumentsBySubmission(submissionId),
    listIntegrityMatchesByCheck(check.id)
  ]);
  const writingTraces = buildWritingTraceReports(traces, documents, matches);
  const resultByDocumentId = new Map((check.documentResults ?? []).map((result) => [result.documentId, result]));
  const sourceIds = [...new Set(matches.flatMap((match) => (match.sourceDocumentId ? [match.sourceDocumentId] : [])))];
  const sources = await getIntegritySourceDocuments(orgId, sourceIds);
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const accessByCourseId = await buildSourceAccess(sources, viewerProfileId);

  return {
    entitlement,
    check: toCheckSummary(check),
    documents: documents.map((document) => {
      const result = resultByDocumentId.get(document.id);

      return {
        id: document.id,
        questionId: document.questionId,
        sourceKind: document.sourceKind,
        text: document.text,
        wordCount: document.wordCount,
        matchedWords: result?.matchedWords ?? null,
        similarityPercent: result?.similarityPercent ?? null,
        excludedSpans: result?.excludedSpans ?? [],
        flags: result?.flags ?? null,
        paraphraseWords: result?.paraphraseWords ?? null,
        paraphrasePercent: result?.paraphrasePercent ?? null,
        language: result?.language ?? document.language ?? null
      };
    }),
    matches: matches.map((match) => {
      const source = match.sourceDocumentId ? sourceById.get(match.sourceDocumentId) : undefined;
      const canView = Boolean(source?.courseId && accessByCourseId.get(source.courseId));

      return {
        id: match.id,
        documentId: match.documentId,
        sourceKind: match.sourceKind,
        matchType: match.matchType,
        matchedWords: match.matchedWords,
        spans: match.spans,
        crossLanguage: match.crossLanguage,
        sourceLanguage: match.sourceLanguage,
        web: match.sourceKind === 'web' ? { url: match.sourceUrl, title: match.sourceTitle } : null,
        source: source
          ? {
              documentId: source.id,
              submissionId: source.submissionId,
              courseId: source.courseId,
              courseTitle: source.courseTitle,
              exerciseId: source.exerciseId,
              exerciseTitle: source.exerciseTitle,
              submittedAt: source.submittedAt,
              studentName: canView ? source.studentName : null,
              canView
            }
          : null
      };
    }),
    writingTraces
  };
}

/**
 * The text of one matched source with the matched offsets in it. Throws 403 unless the viewer can grade
 * the course the source submission belongs to.
 */
export async function getSubmissionOriginalitySource(
  courseId: string,
  submissionId: string,
  matchId: string,
  viewerProfileId: string
) {
  await requireCourseSubmission(courseId, submissionId);
  const orgId = await requireCourseOrgId(courseId);
  const check = await getIntegrityCheckBySubmissionId(submissionId);
  if (!check || check.orgId !== orgId) {
    throw new AppError('Originality check not found', ErrorCodes.INTEGRITY_CHECK_NOT_FOUND, 404);
  }

  const match = await getIntegrityMatch(check.id, matchId);
  if (!match?.sourceDocumentId) {
    throw new AppError('Matched source not found', ErrorCodes.INTEGRITY_SOURCE_NOT_FOUND, 404);
  }

  const [source] = await getIntegritySourceDocuments(orgId, [match.sourceDocumentId]);
  if (!source) {
    throw new AppError('Matched source was removed', ErrorCodes.INTEGRITY_SOURCE_NOT_FOUND, 404);
  }

  const canView = Boolean(source.courseId && (await canAccessCourseSubmissions(source.courseId, viewerProfileId)));
  if (!canView) {
    throw new AppError('You cannot view submissions of that course', ErrorCodes.INTEGRITY_SOURCE_FORBIDDEN, 403);
  }

  return {
    matchId: match.id,
    documentId: source.id,
    submissionId: source.submissionId,
    courseId: source.courseId,
    courseTitle: source.courseTitle,
    exerciseId: source.exerciseId,
    exerciseTitle: source.exerciseTitle,
    submittedAt: source.submittedAt,
    studentName: source.studentName,
    text: source.text,
    spans: match.spans.map((span) => ({ start: span.sourceStart, end: span.sourceEnd, type: span.type }))
  };
}

/**
 * Every submission of an exercise with its Originality summary, the score distribution and the exercise's
 * effective settings.
 */
export async function getExerciseOriginalityOverview(courseId: string, exerciseId: string) {
  const orgId = await requireCourseOrgId(courseId);
  const [rows, orgSettings, exerciseSettings, entitlement] = await Promise.all([
    listIntegrityChecksForExercise(exerciseId),
    getIntegrityOrgSettings(orgId),
    getIntegrityExerciseSettings(exerciseId),
    getIntegrityEntitlement(orgId)
  ]);
  const policy = resolveIntegrityExercisePolicy(resolveIntegrityOrgPolicy(orgSettings), exerciseSettings);
  const scores = rows.flatMap((row) =>
    row.status === 'completed' && row.similarityPercent !== null ? [row.similarityPercent] : []
  );
  const averageSimilarity =
    scores.length === 0 ? null : Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10;
  const flaggedCount = rows.filter((row) => countIntegrityFlags(row.flags) > 0).length;
  const distribution = SIMILARITY_BUCKETS.map((bucket) => {
    const bucketCount = scores.filter((score) => score >= bucket.min && score < bucket.max).length;

    return { label: bucket.label, count: bucketCount };
  });

  return {
    entitlement,
    enabled: policy.enabled,
    summary: {
      submissions: rows.length,
      checked: scores.length,
      flagged: flaggedCount,
      averageSimilarity,
      distribution
    },
    submissions: rows.map((row) => ({
      submissionId: row.submissionId,
      submittedAt: row.submittedAt,
      studentName: row.studentName,
      checkId: row.checkId,
      status: row.status,
      trigger: row.trigger,
      similarityPercent: row.similarityPercent,
      paraphrasePercent: row.paraphrasePercent,
      flagCount: countIntegrityFlags(row.flags),
      reviewStatus: row.reviewStatus,
      completedAt: row.completedAt
    }))
  };
}

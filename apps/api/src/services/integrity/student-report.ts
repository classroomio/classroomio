import { getGroupMemberIdByCourseAndProfile } from '@cio/db/queries/group';
import {
  getIntegrityCheckBySubmissionId,
  getIntegrityExerciseSettings,
  getIntegrityOrgSettings,
  getIntegrityCheckResultBySubmissionId,
  getIntegritySourceDocuments,
  type TIntegrityCheckResult
} from '@cio/db/queries/integrity';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import { getSubmissionById } from '@cio/db/queries/submission';
import type { TIntegrityCheck } from '@cio/db/types';
import type { TIntegrityStudentVisibility } from '@cio/utils/validation/integrity';
import { resolveIntegrityExercisePolicy, resolveIntegrityOrgPolicy } from '@cio/core/services/integrity/policy';

import { AppError, ErrorCodes } from '@api/utils/errors';

type TStudentSourceKind = 'same_course_submission' | 'other_course_submission' | 'web' | 'removed';

type TStudentOriginalitySpan = {
  start: number;
  end: number;
  type: string;
  quoted: boolean;
  cited: boolean;
  inBibliography: boolean;
  sourceKey: string;
};

type TStudentOriginalityReport = {
  visibility: TIntegrityStudentVisibility;
  check: { status: string; similarityPercent: number | null; completedAt: string | null } | null;
  documents: Array<{
    id: string;
    questionId: number;
    sourceKind: string;
    text: string;
    similarityPercent: number | null;
    spans: TStudentOriginalitySpan[];
  }>;
  sources: Array<{
    key: string;
    kind: TStudentSourceKind;
    url: string | null;
    title: string | null;
    matchedWords: number;
  }>;
};

function toStudentCheck(check: TIntegrityCheck | null): TStudentOriginalityReport['check'] {
  if (!check) return null;

  const similarityPercent = check.status === 'completed' ? check.similarityPercent : null;

  return { status: check.status, similarityPercent, completedAt: check.completedAt };
}

async function requireOwnSubmission(courseId: string, exerciseId: string, submissionId: string, profileId: string) {
  const [submission, groupMemberId] = await Promise.all([
    getSubmissionById(submissionId),
    getGroupMemberIdByCourseAndProfile(courseId, profileId)
  ]);
  const isOwn =
    Boolean(submission && groupMemberId) &&
    submission!.courseId === courseId &&
    submission!.exerciseId === exerciseId &&
    submission!.submittedBy === groupMemberId;

  if (!isOwn) throw new AppError('Submission not found', ErrorCodes.SUBMISSION_NOT_FOUND, 404);
}

async function buildFullReport(
  result: TIntegrityCheckResult,
  courseId: string
): Promise<Pick<TStudentOriginalityReport, 'check' | 'documents' | 'sources'>> {
  const { check, documents, matches } = result;
  const sourceIds = [...new Set(matches.flatMap((match) => (match.sourceDocumentId ? [match.sourceDocumentId] : [])))];
  const sourceDocuments = await getIntegritySourceDocuments(check.orgId, sourceIds);
  const courseIdBySourceId = new Map(sourceDocuments.map((source) => [source.id, source.courseId]));
  const resultByDocumentId = new Map((check.documentResults ?? []).map((result) => [result.documentId, result]));

  const sources = matches.map((match) => {
    const isWeb = match.sourceKind === 'web';
    const sourceCourseId = match.sourceDocumentId ? courseIdBySourceId.get(match.sourceDocumentId) : undefined;
    const kind: TStudentSourceKind = isWeb
      ? 'web'
      : sourceCourseId === undefined
        ? 'removed'
        : sourceCourseId === courseId
          ? 'same_course_submission'
          : 'other_course_submission';
    const url = isWeb ? match.sourceUrl : null;
    const title = isWeb ? match.sourceTitle : null;

    return { key: match.id, kind, url, title, matchedWords: match.matchedWords };
  });

  const studentDocuments = documents.map((document) => {
    const spans = matches.flatMap((match) =>
      match.documentId !== document.id
        ? []
        : match.spans.map((span) => ({
            start: span.start,
            end: span.end,
            type: span.type,
            quoted: span.quoted,
            cited: span.cited,
            inBibliography: span.inBibliography,
            sourceKey: match.id
          }))
    );
    const similarityPercent = resultByDocumentId.get(document.id)?.similarityPercent ?? null;

    return {
      id: document.id,
      questionId: document.questionId,
      sourceKind: document.sourceKind,
      text: document.text,
      similarityPercent,
      spans
    };
  });

  return { check: toStudentCheck(check), documents: studentDocuments, sources };
}

/**
 * The Originality report a student sees for their own submission, filtered by the exercise's student
 * visibility. Never includes another student's text, name or submission, the matched course, flags or the
 * teacher's review. Throws 404 unless the submission is the caller's own in this course and exercise.
 */
export async function getStudentOriginalityReport(
  courseId: string,
  exerciseId: string,
  submissionId: string,
  profileId: string
): Promise<TStudentOriginalityReport> {
  await requireOwnSubmission(courseId, exerciseId, submissionId, profileId);

  const orgId = await getOrgIdByCourseId(courseId);
  if (!orgId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  const [orgSettings, exerciseSettings, check] = await Promise.all([
    getIntegrityOrgSettings(orgId),
    getIntegrityExerciseSettings(exerciseId),
    getIntegrityCheckBySubmissionId(submissionId)
  ]);
  const orgPolicy = resolveIntegrityOrgPolicy(orgSettings);
  const { studentVisibility } = resolveIntegrityExercisePolicy(orgPolicy, exerciseSettings);
  const ownCheck = check && check.orgId === orgId ? check : null;

  if (studentVisibility === 'hidden') {
    return { visibility: 'hidden', check: null, documents: [], sources: [] };
  }

  const studentCheck = toStudentCheck(ownCheck);
  if (studentVisibility === 'score_only' || ownCheck?.status !== 'completed') {
    return { visibility: studentVisibility, check: studentCheck, documents: [], sources: [] };
  }

  const result = await getIntegrityCheckResultBySubmissionId(submissionId);
  if (result?.check.orgId !== orgId || result.check.status !== 'completed') {
    return { visibility: studentVisibility, check: toStudentCheck(result?.check ?? null), documents: [], sources: [] };
  }

  const fullReport = await buildFullReport(result, courseId);

  return { visibility: studentVisibility, ...fullReport };
}

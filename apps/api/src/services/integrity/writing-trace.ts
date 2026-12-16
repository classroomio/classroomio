import {
  getIntegrityExerciseSettings,
  getIntegrityOrgSettings,
  insertIntegrityWritingTraces,
  listSubmissionAnswerRefs
} from '@cio/db/queries/integrity';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import type { TNewIntegrityWritingTrace } from '@cio/db/types';
import type { TWritingTraceInput } from '@cio/utils/validation/integrity';
import { getIntegrityEntitlement } from '@cio/core/services/integrity/entitlement';
import { resolveIntegrityExercisePolicy, resolveIntegrityOrgPolicy } from '@cio/core/services/integrity/policy';
import { prepareWritingTrace } from '@cio/core/services/integrity/writing-trace';

import { AppError, ErrorCodes } from '@api/utils/errors';

async function isWritingProcessOn(orgId: string, exerciseId: string): Promise<boolean> {
  const [entitlement, orgSettings, exerciseSettings] = await Promise.all([
    getIntegrityEntitlement(orgId),
    getIntegrityOrgSettings(orgId),
    getIntegrityExerciseSettings(exerciseId)
  ]);
  if (!entitlement.entitled) return false;

  const policy = resolveIntegrityExercisePolicy(resolveIntegrityOrgPolicy(orgSettings), exerciseSettings);

  return policy.processEvidenceEnabled;
}

/**
 * Whether the exercise records writing-process evidence, so the take view can show its notice before the
 * student writes.
 */
export async function getExerciseWritingProcessStatus(courseId: string, exerciseId: string) {
  const orgId = await getOrgIdByCourseId(courseId);
  if (!orgId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  const enabled = await isWritingProcessOn(orgId, exerciseId);

  return { enabled };
}

/**
 * Stores the writing traces sent with a new submission when the exercise records writing-process
 * evidence. Only essay answers keep a trace, and paste text is dropped after it is located. Never throws:
 * a trace must not fail a submission.
 */
export async function recordSubmissionWritingTraces(
  courseId: string,
  exerciseId: string,
  submissionId: string,
  traces: TWritingTraceInput[] | undefined
): Promise<number> {
  if (!traces || traces.length === 0) return 0;

  try {
    const orgId = await getOrgIdByCourseId(courseId);
    if (!orgId || !(await isWritingProcessOn(orgId, exerciseId))) return 0;

    const questionIds = [...new Set(traces.map((trace) => trace.questionId))];
    const answers = await listSubmissionAnswerRefs(submissionId, questionIds);
    const answerByQuestionId = new Map(answers.map((answer) => [answer.questionId, answer]));
    const rows: TNewIntegrityWritingTrace[] = traces.flatMap((trace) => {
      const answer = answerByQuestionId.get(trace.questionId);
      const prepared = answer ? prepareWritingTrace(trace, answer.answerData) : null;
      if (!answer || !prepared) return [];

      return [
        {
          orgId,
          submissionId,
          questionAnswerId: answer.questionAnswerId,
          questionId: trace.questionId,
          summary: prepared.summary,
          pasteSpans: prepared.pasteSpans,
          timeline: prepared.timeline
        }
      ];
    });

    return await insertIntegrityWritingTraces(rows);
  } catch (error) {
    console.error('recordSubmissionWritingTraces error:', error);
    return 0;
  }
}

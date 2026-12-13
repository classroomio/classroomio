import { enforceTokenBalance, recordTokenUsage } from '@cio/core/services/agent/usage';
import type { TokenUsage } from '@cio/ai-assistant';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { AppError } from '@api/utils/errors';

const ORG_LEVEL_USAGE_COURSE_ID = '00000000-0000-0000-0000-000000000000';

export interface AuxiliaryUsageInput {
  orgId: string;
  userId: string;
  courseId?: string | null;
}

/** Throws TOKEN_LIMIT_REACHED (402) when the org has no remaining token balance. */
export async function assertAuxiliaryLlmAllowed(orgId: string): Promise<void> {
  await enforceTokenBalance(orgId);
}

/** Throws unless the course exists and belongs to the caller's organization. */
export async function assertCourseInOrg(courseId: string, orgId: string): Promise<void> {
  const courseOrgId = await getCourseOrganizationId(courseId);

  if (!courseOrgId) {
    throw new AppError('Course not found', 'COURSE_NOT_FOUND', 404);
  }

  if (courseOrgId !== orgId) {
    throw new AppError('Course does not belong to this organization', 'COURSE_ORG_MISMATCH', 403);
  }
}

/** Records platform-paid LLM usage against the org; usage without a course is attributed to the org-level bucket. */
export async function recordAuxiliaryLlmUsage(
  input: AuxiliaryUsageInput,
  usage: TokenUsage,
  modelName: string
): Promise<void> {
  const courseId = input.courseId ?? ORG_LEVEL_USAGE_COURSE_ID;

  await recordTokenUsage(input.orgId, input.userId, courseId, usage, modelName);
}

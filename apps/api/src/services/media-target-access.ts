import { getCourseIdOfAssetTarget, listAssetUsagesByAsset } from '@cio/db/queries/assets';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import { ROLE } from '@cio/utils/constants';
import type { TAssetAttach, TAssetDetach } from '@cio/utils/validation/assets';

import { AppError, ErrorCodes } from '@api/utils/errors';

interface MediaEditor {
  orgId: string;
  profileId: string;
  /** The role in the organization, not in a course. */
  roleId: number | null;
}

/**
 * Keeps someone who only teaches courses to the lessons, activities, exercises and questions of those courses.
 * Organization admins and tutors may use every target.
 * @throws AppError 403 when the target is not in a course they teach
 */
export async function assertCanAttachMedia(
  editor: MediaEditor,
  target: Pick<TAssetAttach, 'targetType' | 'targetId'>
): Promise<void> {
  if (isOrgTeamRole(editor.roleId)) return;

  await assertTeachesTarget(editor, target);
}

/** The same rule as `assertCanAttachMedia`, for a usage named by its id or by its target. */
export async function assertCanDetachMedia(editor: MediaEditor, assetId: string, input: TAssetDetach): Promise<void> {
  if (isOrgTeamRole(editor.roleId)) return;

  await assertTeachesTarget(editor, await findDetachTarget(editor.orgId, assetId, input));
}

function isOrgTeamRole(roleId: number | null): boolean {
  return roleId === ROLE.ADMIN || roleId === ROLE.TUTOR;
}

async function findDetachTarget(orgId: string, assetId: string, input: TAssetDetach) {
  if (!input.usageId) return input;

  const usages = await listAssetUsagesByAsset(assetId, orgId);

  return usages.find((usage) => usage.id === input.usageId);
}

async function assertTeachesTarget(
  { orgId, profileId }: MediaEditor,
  target: { targetType?: string; targetId?: string } | undefined
): Promise<void> {
  if (target?.targetType && target.targetId) {
    const { targetType, targetId } = target;
    const courseId = await getCourseIdOfAssetTarget(orgId, { targetType, targetId });
    if (courseId && (await isCourseTeamMemberOrOrgAdmin(courseId, profileId))) return;
  }

  throw new AppError('You do not teach the course this belongs to', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403);
}

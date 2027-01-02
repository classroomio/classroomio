import { getOrganizationMemberRoleId } from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { isOrgTeamRole, resolveKbReaderScope } from '@api/services/kb/access';
import { assertAutomationActor } from '../shared';

export type KbApiActor = {
  organizationId: string;
  userId: string;
  roleId: number;
};

/**
 * The key creator as a Knowledge Base reader, with their current role in the organization, so a demoted or
 * removed creator loses access at once. Throws 401 without an actor and 403 when they are no longer a member.
 */
export async function resolveKbApiActor(organizationId: string, actorId: string | null): Promise<KbApiActor> {
  assertAutomationActor(actorId);

  const roleId = await getOrganizationMemberRoleId(organizationId, actorId);
  if (roleId === null) {
    throw new AppError('Automation actor must be an organization member', ErrorCodes.UNAUTHORIZED, 403);
  }

  return { organizationId, userId: actorId, roleId };
}

/** Like `resolveKbApiActor`, but the key creator must be an admin or tutor. */
export async function resolveKbApiTeamActor(organizationId: string, actorId: string | null): Promise<KbApiActor> {
  const actor = await resolveKbApiActor(organizationId, actorId);
  if (!isOrgTeamRole(actor.roleId)) {
    throw new AppError(
      'Automation actor must be an organization admin or tutor',
      ErrorCodes.ORG_TEAM_NOT_AUTHORIZED,
      403
    );
  }

  return actor;
}

/** Like `resolveKbApiActor`, but the key creator must be an org admin. */
export async function resolveKbApiAdminActor(organizationId: string, actorId: string | null): Promise<KbApiActor> {
  const actor = await resolveKbApiActor(organizationId, actorId);
  if (actor.roleId !== ROLE.ADMIN) {
    throw new AppError('Automation actor must be an organization admin', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403);
  }

  return actor;
}

export function kbApiReaderScope(actor: KbApiActor) {
  return resolveKbReaderScope(actor.roleId);
}

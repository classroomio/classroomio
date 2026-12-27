import { AppError, ErrorCodes } from '@api/utils/errors';
import type { DbOrTxClient } from '@cio/db/drizzle';
import {
  createKbSpace,
  ensureKbSpaceSlugs,
  getKbSpaceForOrganization,
  getNextKbSpaceSortOrder,
  kbReaderSpaceVisibilities,
  listKbSpaces,
  reorderKbSpaces,
  updateKbSpace
} from '@cio/db/queries/kb';
import type { TCreateKbSpace, TReorderKbSpaces, TUpdateKbSpace } from '@cio/utils/validation/kb';
import { isOrgTeamRole, resolveKbReaderScope } from './access';

const DEFAULT_KB_SPACE = { name: 'Team', icon: '👥', visibility: 'team' } as const;

function assertKbSpaceManager(roleId: number) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Only admins and tutors can manage spaces', ErrorCodes.FORBIDDEN, 403);
  }
}

/** Spaces the caller may see: every space for the team, member and public spaces for everyone else. */
export async function listKbSpacesService(organizationId: string, roleId: number) {
  const scope = resolveKbReaderScope(roleId);

  return listKbSpaces(organizationId, scope === 'team' ? undefined : kbReaderSpaceVisibilities(scope));
}

export async function createKbSpaceService(
  organizationId: string,
  userId: string,
  roleId: number,
  data: TCreateKbSpace
) {
  assertKbSpaceManager(roleId);

  const sortOrder = await getNextKbSpaceSortOrder(organizationId);

  return createKbSpace({
    organizationId,
    name: data.name,
    icon: data.icon ?? null,
    visibility: data.visibility,
    sortOrder,
    createdBy: userId
  });
}

export async function updateKbSpaceService(
  organizationId: string,
  roleId: number,
  spaceId: string,
  data: TUpdateKbSpace
) {
  assertKbSpaceManager(roleId);

  const updated = await updateKbSpace(organizationId, spaceId, data);
  if (!updated) {
    throw new AppError('Space not found', ErrorCodes.NOT_FOUND, 404);
  }

  if (updated.visibility !== 'team') {
    await ensureKbSpaceSlugs(organizationId, spaceId);
  }

  return updated;
}

export async function reorderKbSpacesService(organizationId: string, roleId: number, data: TReorderKbSpaces) {
  assertKbSpaceManager(roleId);
  await reorderKbSpaces(organizationId, data.spaceIds);

  return listKbSpaces(organizationId);
}

/** Loads a space that must belong to the organization, or fails as not found. */
export async function getOrganizationKbSpace(organizationId: string, spaceId: string) {
  const space = await getKbSpaceForOrganization(organizationId, spaceId);
  if (!space) {
    throw new AppError('Space not found', ErrorCodes.NOT_FOUND, 404, 'spaceId');
  }

  return space;
}

/** The space new organization pages land in when none is picked: the first space, created if the org has none. */
export async function ensureDefaultKbSpace(organizationId: string, userId: string) {
  const [first] = await listKbSpaces(organizationId);
  if (first) {
    return first;
  }

  return createKbSpace({ organizationId, ...DEFAULT_KB_SPACE, sortOrder: 0, createdBy: userId });
}

/** The first team-only space, or a new "Team" space after the existing ones when the org has none. */
export async function ensureTeamKbSpace(organizationId: string, userId: string, dbClient?: DbOrTxClient) {
  const [teamSpace] = await listKbSpaces(organizationId, ['team'], dbClient);
  if (teamSpace) {
    return teamSpace;
  }

  const sortOrder = await getNextKbSpaceSortOrder(organizationId, dbClient);

  return createKbSpace({ organizationId, ...DEFAULT_KB_SPACE, sortOrder, createdBy: userId }, dbClient);
}

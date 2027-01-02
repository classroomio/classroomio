import type {
  TPublicApiCreateKbSpace,
  TPublicApiKbSpaceParam,
  TPublicApiReorderKbSpaces,
  TPublicApiUpdateKbSpace
} from '@cio/utils/validation/public-api';
import {
  createKbSpaceService,
  listKbSpacesService,
  reorderKbSpacesService,
  updateKbSpaceService
} from '@api/services/kb/spaces';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { resolveKbApiActor } from './actor';
import { toPublicKbSpace } from './responses';

/** Spaces the key creator may see: every space for admins and tutors, member and public spaces for others. */
export async function listPublicApiKbSpacesService(orgId: string, actorId: string | null) {
  const actor = await resolveKbApiActor(orgId, actorId);
  const spaces = await listKbSpacesService(orgId, actor.roleId);

  return spaces.map(toPublicKbSpace);
}

export async function getPublicApiKbSpaceService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbSpaceParam
) {
  const spaces = await listPublicApiKbSpacesService(orgId, actorId);
  const space = spaces.find((candidate) => candidate.id === params.spaceId);
  if (!space) {
    throw new AppError('Space not found', ErrorCodes.NOT_FOUND, 404);
  }

  return space;
}

export async function createPublicApiKbSpaceService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiCreateKbSpace
) {
  const actor = await resolveKbApiActor(orgId, actorId);
  const space = await createKbSpaceService(orgId, actor.userId, actor.roleId, payload);

  return toPublicKbSpace(space);
}

export async function updatePublicApiKbSpaceService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbSpaceParam,
  payload: TPublicApiUpdateKbSpace
) {
  const actor = await resolveKbApiActor(orgId, actorId);
  const space = await updateKbSpaceService(orgId, actor.roleId, params.spaceId, payload);

  return toPublicKbSpace(space);
}

export async function reorderPublicApiKbSpacesService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiReorderKbSpaces
) {
  const actor = await resolveKbApiActor(orgId, actorId);
  const spaces = await reorderKbSpacesService(orgId, actor.roleId, payload);

  return spaces.map(toPublicKbSpace);
}

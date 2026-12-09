import type {
  TPublicApiAddLearningPathEnrollmentRule,
  TPublicApiLearningPathEnrollmentRuleParam,
  TPublicApiLearningPathParam,
  TPublicApiSetLearningPathTags
} from '@cio/utils/validation/public-api';
import {
  addPathEnrollmentRuleService,
  listPathEnrollmentRulesService,
  removePathEnrollmentRuleService
} from '@api/services/learning-path/enrollment-rules';
import { setLearningPathTagsService } from '@api/services/learning-path/tags';

import { assertLearningPathBelongsToOrganization, requireV1Actor, resolveV1OrgRoles } from './learning-path';

/** Groups enrolled in an org path, with member counts; path tutors and org admins only. */
export async function listPublicApiLearningPathEnrollmentRulesService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return listPathEnrollmentRulesService(path.id, resolvedActorId, orgRoles);
}

/** Enrols a cohort (tutors and admins) or all learners (admins only) in an org path. */
export async function addPublicApiLearningPathEnrollmentRuleService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  payload: TPublicApiAddLearningPathEnrollmentRule
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return addPathEnrollmentRuleService(path.id, payload, resolvedActorId, orgRoles);
}

/** Removes a group from an org path; members with no other way in leave it in the background. */
export async function removePublicApiLearningPathEnrollmentRuleService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathEnrollmentRuleParam
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return removePathEnrollmentRuleService(path.id, params.ruleId, resolvedActorId, orgRoles);
}

/** Replaces an org path's tags; path tutors and org admins only. */
export async function setPublicApiLearningPathTagsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  payload: TPublicApiSetLearningPathTags
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return setLearningPathTagsService(path.id, payload, resolvedActorId, orgRoles);
}

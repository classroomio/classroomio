import type {
  TPublicApiCourseParam,
  TPublicApiCourseTemplateParam,
  TPublicApiCourseTemplatesQuery,
  TPublicApiCreateCourseFromTemplate,
  TPublicApiSaveCourseTemplate,
  TPublicApiSetCourseTemplateSharing
} from '@cio/utils/validation/public-api';
import {
  createCourseFromTemplate,
  getCourseTemplatePreview,
  listCourseTemplates,
  saveCourseAsTemplate,
  setTemplateSharing
} from '@api/services/course/course-template';
import { getOrganizationById } from '@cio/db/queries/organization';
import { pushTemplateUpdates } from '@api/services/course/template-sync';
import { assertAutomationActor, assertOrgAdmin, assertOrgTeamMember, paginateInMemory } from '../shared';

type PublicTemplateSource = 'org' | 'account' | 'global';

type InternalTemplateCard = {
  id: string;
  title: string;
  description: string | null;
  type: string | null;
  bannerImage: string | null;
  createdAt: string | null;
  templateShareScope: 'ORGANIZATION' | 'ACCOUNT';
  lastUsedAt: string | null;
  sourceOrg?: { id: string; name: string; avatarUrl: string | null };
};

function toPublicTemplateCard(card: InternalTemplateCard, source: PublicTemplateSource) {
  const { templateShareScope, sourceOrg, ...rest } = card;

  return {
    ...rest,
    source,
    shareScope: templateShareScope,
    sourceOrg: source === 'account' ? (sourceOrg ?? null) : null
  };
}

async function apiKeyActorName(orgId: string) {
  const organization = await getOrganizationById(orgId);

  return organization?.name ?? 'Your organization';
}

/** Mirrors `GET /course/template`: org admins and tutors. Org templates come first, then global ones. */
export async function listCourseTemplatesService(
  orgId: string,
  actorId: string | null,
  query: TPublicApiCourseTemplatesQuery
) {
  await assertOrgTeamMember(orgId, actorId);

  const { org, account, global } = await listCourseTemplates(orgId);
  const wantOrg = query.source === 'all' || query.source === 'org';
  const wantAccount = query.source === 'all' || query.source === 'account';
  const wantGlobal = query.source === 'all' || query.source === 'global';
  const templates = [
    ...(wantOrg ? org.map((card) => toPublicTemplateCard(card, 'org')) : []),
    ...(wantAccount ? account.map((card) => toPublicTemplateCard(card, 'account')) : []),
    ...(wantGlobal ? global.map((card) => toPublicTemplateCard(card, 'global')) : [])
  ];

  return paginateInMemory(templates, query);
}

/** Mirrors `GET /course/template/:templateId/preview`: org admins and tutors. */
export async function getCourseTemplateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseTemplateParam
) {
  await assertOrgTeamMember(orgId, actorId);

  const { global, curated, ...preview } = await getCourseTemplatePreview(params.templateId, orgId);
  const source = global ? (curated ? ('global' as const) : ('account' as const)) : ('org' as const);

  return { ...preview, curated, source };
}

/** Mirrors `POST /course/template/:templateId/course` (`orgAdminMiddleware`): org admins only. */
export async function createCourseFromTemplateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseTemplateParam,
  payload: TPublicApiCreateCourseFromTemplate
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);

  return createCourseFromTemplate(params.templateId, orgId, actorId, payload.title);
}

/** Mirrors `POST /course/:courseId/template` (`orgAdminMiddleware`): org admins only, within the plan's template limit. */
export async function saveCourseAsTemplateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam,
  payload: TPublicApiSaveCourseTemplate
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);

  return saveCourseAsTemplate(params.courseId, orgId, actorId, payload.title);
}

/** Mirrors `PUT /course/template/:courseId/sharing` (`orgAdminMiddleware`): org admins only. */
export async function setCourseTemplateSharingService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseTemplateParam,
  payload: TPublicApiSetCourseTemplateSharing
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);

  return setTemplateSharing(params.templateId, orgId, payload.scope, {
    userId: actorId,
    name: await apiKeyActorName(orgId)
  });
}

/** Mirrors `POST /course/template/:templateId/push-updates` (`orgAdminMiddleware`): org admins only. */
export async function pushCourseTemplateUpdatesService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseTemplateParam
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);

  return pushTemplateUpdates(params.templateId, orgId, { userId: actorId, name: await apiKeyActorName(orgId) });
}

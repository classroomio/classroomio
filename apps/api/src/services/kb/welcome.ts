import { createKbPageBlock } from '@cio/core/services/block/kb-page-block';
import {
  claimKbWelcomePageState,
  clearKbWelcomePageState,
  createKbPage,
  getFirstActiveOrganizationAdminId,
  getKbWelcomePageState,
  setKbWelcomePageId
} from '@cio/db/queries/kb';
import {
  getKbBuiltInTemplateById,
  KB_WELCOME_TEMPLATE_ID,
  kbPageCoverUrl
} from '@cio/utils/constants/kb-page-templates';
import { isOrgTeamRole } from './access';
import { ensureTeamKbSpace } from './spaces';

const pendingWelcomePages = new Map<string, Promise<void>>();

/**
 * Adds the "Why use the ClassroomIO Knowledge Base" page, published in the first team-only space (a new "Team"
 * space when there is none) and owned by `ownerId`. It does not count against the plan's page limit.
 */
export async function createKbWelcomePage(organizationId: string, ownerId: string) {
  const template = getKbBuiltInTemplateById(KB_WELCOME_TEMPLATE_ID)!;
  const space = await ensureTeamKbSpace(organizationId, ownerId);
  const coverImageUrl = kbPageCoverUrl(template.coverPhotoId);

  const kbPage = await createKbPage({
    organizationId,
    ownerId,
    title: template.title,
    content: '',
    plainText: '',
    origin: 'organization',
    visibility: 'team',
    spaceId: space.id,
    status: 'published',
    isTemplate: false,
    courseId: null,
    lessonId: null,
    videoAnchors: [],
    parentId: null,
    sortOrder: 0,
    icon: template.icon,
    coverImageUrl
  });

  await createKbPageBlock(kbPage.id, { type: 'note', data: {}, content: template.html }, { actorProfileId: ownerId });
  await setKbWelcomePageId(organizationId, kbPage.id);

  return kbPage;
}

async function addWelcomePageIfEmpty(organizationId: string) {
  const state = await getKbWelcomePageState(organizationId);
  if (state) return;

  const ownerId = await getFirstActiveOrganizationAdminId(organizationId);
  if (!ownerId) return;

  const claimed = await claimKbWelcomePageState(organizationId, 'created', { whenEmpty: true });
  if (!claimed) {
    await claimKbWelcomePageState(organizationId, 'skipped');
    return;
  }

  try {
    await createKbWelcomePage(organizationId, ownerId);
  } catch (error) {
    await clearKbWelcomePageState(organizationId);
    throw error;
  }
}

/**
 * Gives an organization the welcome page the first time an admin or tutor loads its Knowledge Base with no
 * workspace pages. The decision is recorded on the organization, so the page is added at most once, never to a
 * Knowledge Base that already has pages, and never again after someone deletes it. Concurrent loads on this server
 * share one attempt; across servers the state claim lets only one of them create the page. A failure is logged and
 * retried on the next load rather than failing the caller's request.
 */
export async function ensureKbWelcomePage(organizationId: string, roleId: number): Promise<void> {
  if (!isOrgTeamRole(roleId)) return;

  const pending = pendingWelcomePages.get(organizationId);
  if (pending) return pending;

  const attempt = addWelcomePageIfEmpty(organizationId)
    .catch((error) => console.error('ensureKbWelcomePage error:', error))
    .finally(() => pendingWelcomePages.delete(organizationId));
  pendingWelcomePages.set(organizationId, attempt);

  return attempt;
}

import { createKbPageBlock } from '@cio/core/services/block/kb-page-block';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  claimKbWelcomePageState,
  createKbPage,
  getFirstActiveOrganizationAdminId,
  getKbWelcomePageState,
  setKbWelcomePageId,
  type TKbWelcomePageState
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
 * Writes the welcome page, published in the first team-only space (a new "Team" space when there is none) and owned
 * by `ownerId`, and records it so it never counts against the plan's page limit.
 */
async function writeKbWelcomePage(organizationId: string, ownerId: string, tx: DbOrTxClient) {
  const template = getKbBuiltInTemplateById(KB_WELCOME_TEMPLATE_ID)!;
  const space = await ensureTeamKbSpace(organizationId, ownerId, tx);
  const coverImageUrl = kbPageCoverUrl(template.coverPhotoId);

  const kbPage = await createKbPage(
    {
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
    },
    tx
  );

  await createKbPageBlock(
    kbPage.id,
    { type: 'note', data: {}, content: template.html },
    { actorProfileId: ownerId },
    tx
  );
  await setKbWelcomePageId(organizationId, kbPage.id, tx);

  return kbPage;
}

/**
 * Claims the welcome page and writes it in one transaction, so a failure leaves neither the claim nor a half-made
 * page. Returns the page, or null when the claim was not won.
 */
export async function createKbWelcomePage(
  organizationId: string,
  ownerId: string,
  claim: { whenEmpty?: boolean; overrideSkipped?: boolean }
) {
  return db.transaction(async (tx) => {
    const claimed = await claimKbWelcomePageState(organizationId, 'created', claim, tx);
    if (!claimed) return null;

    return writeKbWelcomePage(organizationId, ownerId, tx);
  });
}

async function addWelcomePageIfEmpty(organizationId: string) {
  const state: TKbWelcomePageState | null = await getKbWelcomePageState(organizationId);
  if (state) return;

  const ownerId = await getFirstActiveOrganizationAdminId(organizationId);
  if (!ownerId) return;

  const created = await createKbWelcomePage(organizationId, ownerId, { whenEmpty: true });
  if (!created) {
    await claimKbWelcomePageState(organizationId, 'skipped');
  }
}

/**
 * Gives an organization the welcome page the first time an admin or tutor loads its Knowledge Base with no
 * workspace pages. The decision is recorded on the organization, so the page is added at most once, never to a
 * Knowledge Base that already has pages, and never again after someone deletes it. Concurrent loads on this server
 * share one attempt; across servers the state claim lets only one of them create the page. A failure rolls back,
 * is logged and is retried on the next load rather than failing the caller's request.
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

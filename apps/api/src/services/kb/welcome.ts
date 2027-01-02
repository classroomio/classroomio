import {
  createKbPageBlock,
  KB_PAGE_BLOCK_LOCALE,
  updateKbPageBlockLocale
} from '@cio/core/services/block/kb-page-block';
import { sanitizeHtml } from '@cio/core/utils/sanitize-html';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getBlockLocale, listOwnerBlockRows } from '@cio/db/queries/block';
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
import { listKbHeadingAnchors } from '@cio/utils/functions/kb-heading-anchors';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { isOrgTeamRole } from './access';
import { ensureTeamKbSpace } from './spaces';
import { PREVIOUS_KB_WELCOME_HTML } from './welcome-previous-templates';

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

/** Where a welcome page stands against the current template. */
export type TKbWelcomePageRefresh = 'current' | 'edited' | 'outdated' | 'refreshed';

const HEADING_OPEN_TAG = /<h([1-6])(\s[^>]*)?>/gi;
const HEADING_ID_ATTRIBUTE = /\s+(?:id|data-toc-id)\s*=\s*(["']).*?\1/gi;

/** Page HTML as the server stores it, without the heading ids that differ from page to page. */
function comparableWelcomeHtml(html: string): string {
  return sanitizeHtml(html).replace(
    HEADING_OPEN_TAG,
    (_tag, level: string, attrs: string | undefined) => `<h${level}${(attrs ?? '').replace(HEADING_ID_ATTRIBUTE, '')}>`
  );
}

/** A heading title without the "3. " number the template gave features after its first version. */
function unnumberedHeadingTitle(title: string): string {
  return title.replace(/^\d+\.\s+/, '');
}

/** The template HTML with the heading ids of `storedHtml` kept on headings of the same title, so section links keep working. */
function withStoredHeadingIds(templateHtml: string, storedHtml: string): string {
  const storedHeadings = listKbHeadingAnchors([storedHtml]);
  const storedIds = new Map(storedHeadings.map((heading) => [unnumberedHeadingTitle(heading.title), heading.id]));
  const templateHeadings = listKbHeadingAnchors([templateHtml]);
  let index = 0;

  return templateHtml.replace(HEADING_OPEN_TAG, (tag, level: string, attrs: string | undefined) => {
    const heading = templateHeadings[index];
    index += 1;
    const id = heading ? storedIds.get(unnumberedHeadingTitle(heading.title)) : null;
    if (!id) return tag;

    return `<h${level}${attrs ?? ''} id="${id}" data-toc-id="${id}">`;
  });
}

/**
 * Moves an organization's welcome page to the current template, only while its body is still exactly an earlier
 * template, apart from heading ids. A page someone edited, extended or emptied is left alone, and so is one edited
 * while this runs, because the save is checked against the block version that was read. Pass `apply: false` to only
 * report what would change.
 */
export async function refreshKbWelcomePage(kbPageId: string, apply: boolean): Promise<TKbWelcomePageRefresh> {
  const rows = await listOwnerBlockRows({ kbPageId });
  const [row] = rows;
  if (rows.length !== 1 || row.block.type !== 'note') return 'edited';

  const stored = await getBlockLocale(row.block.id, KB_PAGE_BLOCK_LOCALE);
  if (!stored?.content) return 'edited';

  const template = getKbBuiltInTemplateById(KB_WELCOME_TEMPLATE_ID)!;
  const storedHtml = comparableWelcomeHtml(stored.content);
  if (storedHtml === comparableWelcomeHtml(template.html)) return 'current';

  const isPreviousTemplate = PREVIOUS_KB_WELCOME_HTML.some((html) => comparableWelcomeHtml(html) === storedHtml);
  if (!isPreviousTemplate) return 'edited';
  if (!apply) return 'outdated';

  const content = withStoredHeadingIds(template.html, stored.content);

  try {
    await updateKbPageBlockLocale(kbPageId, row.block.id, KB_PAGE_BLOCK_LOCALE, {
      content,
      expectedVersion: row.block.version
    });
  } catch (error) {
    if (error instanceof AppError && error.code === ErrorCodes.BLOCK_VERSION_CONFLICT) return 'edited';
    throw error;
  }

  return 'refreshed';
}

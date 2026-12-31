import { getLessonBlockScope } from '@cio/db/queries/block';
import { pickAnyConfiguredProvider } from '@cio/ai-assistant/providers';
import { enforceTokenBalance, recordTokenUsage } from '@cio/core/services/agent/usage';
import { assertStorageCapacityOrThrow } from '@cio/core/services/assets/storage-limit';
import {
  createHtmlPage,
  deriveHtmlPageName,
  getHtmlPageReference,
  lessonShowsHtmlPage,
  readHtmlPage,
  renameHtmlPage
} from '@cio/core/services/block/html-page';
import { signHtmlContentUrl } from '@cio/core/utils/html-content';
import {
  HTML_PAGE_MAX_BYTES,
  type THtmlPage,
  type THtmlPageCreate,
  type THtmlPageGenerate,
  type THtmlPageRename
} from '@cio/utils/validation/block';

type SignedHtmlPage = THtmlPage & { url: string | null };

import { assertOrgTeamMember } from '@api/services/v1/shared';
import { generateHtmlDocument } from '@api/services/agent/html-generation';
import { AppError, ErrorCodes } from '@api/utils/errors';

async function requireLessonOrganization(lessonId: string): Promise<string> {
  const scope = await getLessonBlockScope(lessonId);
  if (!scope) {
    throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
  }

  return scope.organizationId;
}

/**
 * A page outside the lesson belongs to the organization library, which only org admins and tutors may open or rename.
 * @throws AppError 403 when the caller is course staff only and the lesson does not show the page.
 */
export async function assertLessonHtmlPageAccess(
  organizationId: string,
  lessonId: string,
  assetId: string,
  profileId: string | null
): Promise<void> {
  if (await lessonShowsHtmlPage(lessonId, assetId)) return;

  await assertOrgTeamMember(organizationId, profileId);
}

async function storeSignedHtmlPage(input: Parameters<typeof createHtmlPage>[0]): Promise<SignedHtmlPage> {
  const page = await createHtmlPage(input);
  const url = signHtmlContentUrl(page.assetId);

  return { ...page, url };
}

/**
 * Stores an uploaded or pasted HTML page for a lesson's organization.
 * @returns the page reference with a signed URL to show it.
 */
export async function createLessonHtmlPage(
  lessonId: string,
  profileId: string,
  input: THtmlPageCreate
): Promise<SignedHtmlPage> {
  const organizationId = await requireLessonOrganization(lessonId);

  return storeSignedHtmlPage({ organizationId, profileId, name: input.name, html: input.html });
}

/**
 * Generates an HTML page with AI, or rewrites the page `input.assetId` points at, and stores the result as a
 * new page. Charges the lesson's organization for the tokens used.
 * @returns the new page reference with a signed URL to show it.
 * @throws AppError STORAGE_LIMIT_REACHED, before any tokens are used, when the account has no room for a page of the
 * largest allowed size.
 */
export async function generateLessonHtmlPage(
  courseId: string,
  lessonId: string,
  profileId: string,
  input: THtmlPageGenerate
): Promise<SignedHtmlPage> {
  const organizationId = await requireLessonOrganization(lessonId);
  const providerConfig = pickAnyConfiguredProvider();
  if (!providerConfig) {
    throw new AppError('AI assistant is not configured', 'AI_NOT_CONFIGURED', 503);
  }

  if (input.assetId) await assertLessonHtmlPageAccess(organizationId, lessonId, input.assetId, profileId);

  const currentHtml = input.assetId ? await readHtmlPage(input.assetId, organizationId) : undefined;
  if (currentHtml === null) {
    throw new AppError('HTML page not found', ErrorCodes.HTML_PAGE_NOT_FOUND, 404);
  }

  await assertStorageCapacityOrThrow(organizationId, HTML_PAGE_MAX_BYTES);
  await enforceTokenBalance(organizationId);

  const result = await generateHtmlDocument(lessonId, input.prompt, currentHtml, providerConfig);
  await recordTokenUsage(organizationId, profileId, courseId, result.usage, result.modelName);

  const name = deriveHtmlPageName(result.html, 'ai-page.html');

  return storeSignedHtmlPage({ organizationId, profileId, name, html: result.html });
}

/**
 * Reads an HTML page from the lesson's organization library.
 * @returns the page reference with a signed URL to show it.
 * @throws AppError 404 when the page is not in that library.
 */
export async function getLessonLibraryHtmlPage(
  lessonId: string,
  assetId: string,
  profileId: string
): Promise<SignedHtmlPage> {
  const organizationId = await requireLessonOrganization(lessonId);
  await assertLessonHtmlPageAccess(organizationId, lessonId, assetId, profileId);
  const page = await getHtmlPageReference(assetId, organizationId);
  if (!page) {
    throw new AppError('HTML page not found', ErrorCodes.HTML_PAGE_NOT_FOUND, 404);
  }

  return { ...page, url: signHtmlContentUrl(page.assetId) };
}

/**
 * Renames an HTML page in the lesson's organization library; every block that shows it picks up the new name.
 * @returns the page reference with a signed URL to show it.
 * @throws AppError 404 when the page is not in that library.
 */
export async function renameLessonLibraryHtmlPage(
  lessonId: string,
  assetId: string,
  profileId: string,
  input: THtmlPageRename
): Promise<SignedHtmlPage> {
  const organizationId = await requireLessonOrganization(lessonId);
  await assertLessonHtmlPageAccess(organizationId, lessonId, assetId, profileId);
  const page = await renameHtmlPage(assetId, organizationId, input.name);
  if (!page) {
    throw new AppError('HTML page not found', ErrorCodes.HTML_PAGE_NOT_FOUND, 404);
  }

  return { ...page, url: signHtmlContentUrl(page.assetId) };
}

import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { isReservedSiteSlug } from '@cio/utils/constants';
import { isSitePagePath, ZReplaceSiteRedirects } from '@cio/utils/validation/site';
import type { SiteFormSubmission, SitePageSummary, SiteRevision } from '../../utils/types';

dayjs.extend(relativeTime);

export type PageStatusFilter = 'all' | 'published' | 'draft' | 'changed';

export type RedirectDraftRow = { fromPath: string; toPath: string; permanent: boolean };

export type FormBlockOption = { blockId: string; pageId: string | null };

export type SlugError = 'required' | 'invalid' | 'reserved' | 'taken';

const SLUG_MAX_LENGTH = 60;

export function slugifyTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, '');
}

export function normalizeSlugInput(value: string): string {
  return value.trim().replace(/^\/+|\/+$/g, '');
}

export function validatePageSlug(slug: string, takenSlugs: string[]): SlugError | null {
  const normalized = normalizeSlugInput(slug);

  if (!normalized) return 'required';

  if (!isSitePagePath(normalized)) return 'invalid';

  if (isReservedSiteSlug(normalized)) return 'reserved';

  if (takenSlugs.includes(normalized)) return 'taken';

  return null;
}

export function getPageStatusKey(page: Pick<SitePageSummary, 'status' | 'hasUnpublishedChanges'>) {
  if (page.status !== 'PUBLISHED') return 'draft';

  return page.hasUnpublishedChanges ? 'changed' : 'published';
}

export function filterPages(pages: SitePageSummary[], search: string, status: PageStatusFilter): SitePageSummary[] {
  const query = search.trim().toLowerCase();

  return pages.filter((page) => {
    if (status !== 'all' && getPageStatusKey(page) !== status) return false;

    if (!query) return true;

    return page.title.toLowerCase().includes(query) || `/${page.slug}`.toLowerCase().includes(query);
  });
}

export function formatPagePath(slug: string): string {
  return `/${slug}`;
}

export function suggestDuplicateSlug(slug: string, takenSlugs: string[]): string {
  const base = `${slug || 'home'}-copy`;

  if (!takenSlugs.includes(base)) return base;

  let counter = 2;

  while (takenSlugs.includes(`${base}-${counter}`)) counter += 1;

  return `${base}-${counter}`;
}

export function mapRedirectIssues(rows: RedirectDraftRow[]): Record<string, string> {
  const result = ZReplaceSiteRedirects.safeParse({ redirects: rows });

  if (result.success) return {};

  const errors: Record<string, string> = {};

  for (const issue of result.error.issues) {
    const [root, index, field] = issue.path;

    if (root !== 'redirects') continue;

    if (index === undefined) {
      errors.general = 'site.redirects.errors.too_many';

      continue;
    }

    const key = `${String(index)}.${String(field)}`;

    if (errors[key]) continue;

    if (issue.message === 'Duplicate from path') errors[key] = 'site.redirects.errors.duplicate';
    else if (field === 'fromPath') errors[key] = 'site.redirects.errors.from_invalid';
    else errors[key] = 'site.redirects.errors.to_invalid';
  }

  return errors;
}

export function areRedirectRowsEqual(first: RedirectDraftRow[], second: RedirectDraftRow[]): boolean {
  if (first.length !== second.length) return false;

  return first.every(
    (row, index) =>
      row.fromPath === second[index].fromPath &&
      row.toPath === second[index].toPath &&
      row.permanent === second[index].permanent
  );
}

export function trimRedirectRows(rows: RedirectDraftRow[]): RedirectDraftRow[] {
  return rows
    .map((row) => ({ fromPath: row.fromPath.trim(), toPath: row.toPath.trim(), permanent: row.permanent }))
    .filter((row) => row.fromPath !== '' || row.toPath !== '');
}

export function collectFormBlocks(
  submissions: Array<Pick<SiteFormSubmission, 'blockId' | 'pageId'>>,
  known: FormBlockOption[] = []
): FormBlockOption[] {
  const byBlock = new Map<string, FormBlockOption>(known.map((option) => [option.blockId, option]));

  for (const submission of submissions) {
    if (!byBlock.has(submission.blockId)) {
      byBlock.set(submission.blockId, { blockId: submission.blockId, pageId: submission.pageId });
    }
  }

  return [...byBlock.values()];
}

export function humanizeFieldKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();

  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function summarizeSubmission(fields: Record<string, string | boolean>, maxLength = 90): string {
  const text = Object.values(fields)
    .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
    .join(' · ');

  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

export function getRevisionPageTitles(
  revision: Pick<SiteRevision, 'changedPageIds'>,
  pages: Array<Pick<SitePageSummary, 'id' | 'title'>>
): { titles: string[]; deletedCount: number } {
  const titleById = new Map(pages.map((page) => [page.id, page.title]));
  const titles: string[] = [];
  let deletedCount = 0;

  for (const pageId of revision.changedPageIds) {
    const title = titleById.get(pageId);

    if (title === undefined) deletedCount += 1;
    else titles.push(title);
  }

  return { titles, deletedCount };
}

export function downloadBlob(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export function formatRelativeTime(isoDate: string): string {
  return dayjs(isoDate).fromNow();
}

export function formatFullDate(isoDate: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(isoDate));
}

export function findMemberLabel(
  profileId: string | null | undefined,
  members: Array<{ profileId?: string | null; email: string }>
): string | null {
  if (!profileId) return null;

  return members.find((member) => member.profileId === profileId)?.email ?? null;
}

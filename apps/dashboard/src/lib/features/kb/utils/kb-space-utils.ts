import { calDateDiff } from '$lib/utils/functions/date';
import type { KbPageReviewReason, KbSpace, KbSpaceVisibility, SidebarKbPageItem } from './types';
import { kbSourceProviderName } from './kb-source-utils';

/** Parses API timestamps, including Postgres text like `2026-12-12 13:08:40.974+00`. */
export function toKbDate(value: string | null | undefined): Date | null {
  if (!value) return null;

  const isoLike = value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const parsed = new Date(isoLike);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const KB_SPACE_VISIBILITY_OPTIONS: KbSpaceVisibility[] = ['team', 'members', 'anyone'];

/** Translation key for who can read a space. */
export function kbSpaceReaderLabelKey(visibility: KbSpaceVisibility | null | undefined): string {
  return `kb.spaces.readers.${visibility ?? 'team'}.label`;
}

export function kbSpaceReaderHintKey(visibility: KbSpaceVisibility): string {
  return `kb.spaces.readers.${visibility}.hint`;
}

export type KbPageAudienceChip = 'draft' | 'site' | 'members' | 'team';

/** What the page's audience chip says: Draft until published, then who can read it. */
export function kbPageAudienceChip(
  status: string | null | undefined,
  spaceVisibility: KbSpaceVisibility | null | undefined
): KbPageAudienceChip {
  if (status !== 'published') return 'draft';
  if (spaceVisibility === 'anyone') return 'site';
  if (spaceVisibility === 'members') return 'members';

  return 'team';
}

/** Translation key for the toast after publishing, which says who can now read the page. */
export function kbPublishToastKey(spaceVisibility: KbSpaceVisibility | null | undefined): string {
  if (spaceVisibility === 'anyone') return 'kb.publish.toast_site';
  if (spaceVisibility === 'members') return 'kb.publish.toast_members';

  return 'kb.publish.toast_team';
}

export type KbVerificationState =
  | { state: 'none' }
  | { state: 'verified'; until: Date }
  | { state: 'expired'; since: Date };

export function kbVerificationState(verifiedUntil: string | null | undefined, now = new Date()): KbVerificationState {
  const until = toKbDate(verifiedUntil);
  if (!until) return { state: 'none' };

  return until.getTime() >= now.getTime() ? { state: 'verified', until } : { state: 'expired', since: until };
}

export function isKbPageNeedingReview(kbPage: Pick<SidebarKbPageItem, 'verifiedUntil' | 'spaceId'>, now = new Date()) {
  return Boolean(kbPage.spaceId) && kbVerificationState(kbPage.verifiedUntil, now).state === 'expired';
}

/** The review reason as a translation key and its values. */
export function kbReviewReasonText(
  reason: KbPageReviewReason,
  now = new Date()
): { key: string; values: Record<string, string | number> } {
  if (reason.kind === 'lessons_outdated' && reason.source) {
    return {
      key: 'kb.review.reason_lessons_outdated_source',
      values: { count: reason.lessonCount, source: kbSourceProviderName(reason.source) }
    };
  }

  if (reason.kind === 'lessons_outdated') {
    return { key: 'kb.review.reason_lessons_outdated', values: { count: reason.lessonCount } };
  }

  const since = toKbDate(reason.since) ?? now;

  return { key: 'kb.review.reason_expired', values: { time: calDateDiff(since) } };
}

/** Titles of a page's ancestors, root first. */
export function kbPageAncestorTitles(
  kbPage: Pick<SidebarKbPageItem, 'parentId'>,
  byId: Map<string, Pick<SidebarKbPageItem, 'id' | 'title' | 'parentId'>>
): string[] {
  const titles: string[] = [];
  const visited = new Set<string>();
  let parentId = kbPage.parentId;

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;

    titles.unshift(parent.title);
    parentId = parent.parentId;
  }

  return titles;
}

export type KbPagesTab = 'all' | 'review' | 'drafts';

export function parseKbPagesTab(value: string | null): KbPagesTab {
  return value === 'review' || value === 'drafts' ? value : 'all';
}

export function filterKbPagesForTab<T extends Pick<SidebarKbPageItem, 'status' | 'verifiedUntil' | 'spaceId'>>(
  kbPages: T[],
  tab: KbPagesTab,
  now = new Date()
): T[] {
  if (tab === 'review') return kbPages.filter((kbPage) => isKbPageNeedingReview(kbPage, now));
  if (tab === 'drafts') return kbPages.filter((kbPage) => kbPage.status === 'draft');

  return kbPages;
}

export type KbSpaceGroup<T> = { space: KbSpace; kbPages: T[] };

/** Space pages grouped in the spaces' order. Spaces with no matching page are left out. */
export function groupKbPagesBySpace<T extends Pick<SidebarKbPageItem, 'spaceId'>>(
  kbPages: T[],
  spaces: KbSpace[]
): KbSpaceGroup<T>[] {
  return spaces
    .map((space) => ({ space, kbPages: kbPages.filter((kbPage) => kbPage.spaceId === space.id) }))
    .filter((group) => group.kbPages.length > 0);
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** A compact age for list rows: "now", "5m", "3h", "4d", then a short date. */
export function kbShortAge(value: string | null | undefined, now = new Date(), locale = 'en'): string {
  const date = toKbDate(value);
  if (!date) return '';

  const elapsed = Math.max(0, now.getTime() - date.getTime());
  if (elapsed < MINUTE_MS) return 'now';
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}m`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}h`;
  if (elapsed < 30 * DAY_MS) return `${Math.floor(elapsed / DAY_MS)}d`;

  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

/** How many pages each space holds, keyed by space id. */
export function countKbSpacePages(kbPages: Pick<SidebarKbPageItem, 'spaceId'>[]): Map<string, number> {
  const counts = new Map<string, number>();

  for (const kbPage of kbPages) {
    if (!kbPage.spaceId) continue;

    counts.set(kbPage.spaceId, (counts.get(kbPage.spaceId) ?? 0) + 1);
  }

  return counts;
}

/** The space of the first listed page that sits in a known space (the open page, then recently opened ones). */
export function findRecentKbPageSpaceId(
  kbPages: Pick<SidebarKbPageItem, 'id' | 'spaceId'>[],
  spaceIds: string[],
  preferredKbPageIds: (string | null | undefined)[]
): string | null {
  const knownSpaceIds = new Set(spaceIds);
  const spaceIdByKbPageId = new Map(kbPages.map((kbPage) => [kbPage.id, kbPage.spaceId]));

  for (const kbPageId of preferredKbPageIds) {
    const spaceId = kbPageId ? spaceIdByKbPageId.get(kbPageId) : null;

    if (spaceId && knownSpaceIds.has(spaceId)) {
      return spaceId;
    }
  }

  return null;
}

/**
 * The space a new page goes into: the space of the first listed page that sits in a known space (the open page,
 * then recently opened ones), else the first space, else none.
 */
export function resolveNewKbPageSpaceId(
  kbPages: Pick<SidebarKbPageItem, 'id' | 'spaceId'>[],
  spaceIds: string[],
  preferredKbPageIds: (string | null | undefined)[]
): string | null {
  return findRecentKbPageSpaceId(kbPages, spaceIds, preferredKbPageIds) ?? spaceIds[0] ?? null;
}

export const KB_PRIVATE_DESTINATION = 'private';

/**
 * Where "Use template" creates a page by default: the destination last picked, else the current or last opened
 * page's space, else the first team-only space, else Private. A public help-center space is never the default.
 */
export function resolveKbTemplateDestination(params: {
  spaces: Pick<KbSpace, 'id' | 'visibility'>[];
  lastPicked: string | null;
  recentSpaceId: string | null;
}): string {
  const defaultableSpaceIds = new Set(
    params.spaces.filter((space) => space.visibility !== 'anyone').map((space) => space.id)
  );
  const candidates = [params.lastPicked, params.recentSpaceId];

  for (const candidate of candidates) {
    if (candidate === KB_PRIVATE_DESTINATION) return candidate;
    if (candidate && defaultableSpaceIds.has(candidate)) return candidate;
  }

  const firstTeamSpace = params.spaces.find((space) => space.visibility === 'team');

  return firstTeamSpace?.id ?? KB_PRIVATE_DESTINATION;
}

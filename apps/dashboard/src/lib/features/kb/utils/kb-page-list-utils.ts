import { t } from '$lib/utils/functions/translations';
import type { KbPageListItem } from '../utils/types';

export interface KbPageListSection {
  id: string;
  label: string;
  kbPages: KbPageListItem[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseKbPageDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

export function formatPinnedKbPageDate(updatedAt: string) {
  const date = parseKbPageDate(updatedAt);

  if (!date) {
    return '';
  }

  const datePart = new Intl.DateTimeFormat(undefined, {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric'
  }).format(date);
  const dayPart = new Intl.DateTimeFormat(undefined, {
    weekday: 'long'
  })
    .format(date)
    .toUpperCase();

  return `${datePart} ${dayPart}`;
}

export function formatRecentKbPageDay(updatedAt: string) {
  const date = parseKbPageDate(updatedAt);

  if (!date) {
    return '';
  }

  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long'
  }).format(date);
}

export function kbPagePreviewText(kbPage: Pick<KbPageListItem, 'plainText'>) {
  const preview = kbPage.plainText?.trim();

  if (!preview) {
    return t.get('kb.list.no_content');
  }

  return preview;
}

export function formatRecentKbPageMeta(updatedAt: string, kbPage: KbPageListItem) {
  const day = formatRecentKbPageDay(updatedAt);
  const preview = kbPagePreviewText(kbPage);

  return day ? `${day} ${preview}` : preview;
}

export function displayKbPageTitle(title: string) {
  const trimmedTitle = title.trim();
  const defaultTitle = t.get('kb.org.new_page_title');

  return trimmedTitle === defaultTitle || !trimmedTitle ? defaultTitle : trimmedTitle;
}

function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sectionLabelForDate(date: Date, now: Date) {
  const todayStart = startOfLocalDay(now).getTime();
  const dateStart = startOfLocalDay(date).getTime();
  const diffDays = Math.floor((todayStart - dateStart) / DAY_MS);

  if (diffDays <= 7) {
    return t.get('kb.workspace.sections.previous_7_days');
  }

  if (diffDays <= 30) {
    return t.get('kb.workspace.sections.previous_30_days');
  }

  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric'
  }).format(date);
}

export function buildKbPageListSections(kbPages: KbPageListItem[]): KbPageListSection[] {
  const pinnedKbPages = kbPages
    .filter((kbPage) => kbPage.isPinned)
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());

  const unpinnedKbPages = kbPages
    .filter((kbPage) => !kbPage.isPinned)
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());

  const sections: KbPageListSection[] = [];

  if (pinnedKbPages.length > 0) {
    sections.push({
      id: 'pinned',
      label: t.get('kb.workspace.sections.pinned'),
      kbPages: pinnedKbPages
    });
  }

  const grouped = new Map<string, KbPageListItem[]>();
  const now = new Date();

  for (const kbPage of unpinnedKbPages) {
    const date = parseKbPageDate(kbPage.updatedAt);

    if (!date) {
      continue;
    }

    const label = sectionLabelForDate(date, now);
    const bucket = grouped.get(label) ?? [];
    bucket.push(kbPage);
    grouped.set(label, bucket);
  }

  for (const [label, sectionKbPages] of grouped) {
    sections.push({
      id: label,
      label,
      kbPages: sectionKbPages
    });
  }

  return sections;
}

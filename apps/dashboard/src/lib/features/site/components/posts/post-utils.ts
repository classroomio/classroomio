import type { BadgeVariant } from '@cio/ui/base/badge';
import { buildSitePostPath } from '@cio/utils/validation/site';

import type { SitePostStatus } from '../../utils/types';

export type PostStatusFilter = 'all' | SitePostStatus;

export const POST_STATUS_FILTERS: PostStatusFilter[] = ['all', 'published', 'draft', 'scheduled'];

export const POST_STATUS_BADGE_VARIANTS: Record<SitePostStatus, BadgeVariant> = {
  published: 'success',
  scheduled: 'warning',
  draft: 'secondary'
};

export const POST_SEO_TITLE_MAX_LENGTH = 70;
export const POST_SEO_DESCRIPTION_MAX_LENGTH = 160;

export function formatPostPath(homePath: string, slug: string): string {
  return buildSitePostPath(homePath, slug);
}

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * The value a datetime-local input shows for a stored instant, in the viewer's time zone.
 */
export function toDateTimeLocal(isoDate: string | null | undefined): string {
  if (!isoDate) return '';

  const date = new Date(isoDate);

  if (Number.isNaN(date.getTime())) return '';

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * The instant a datetime-local input value stands for in the viewer's time zone, or undefined when it is empty or invalid.
 */
export function fromDateTimeLocal(value: string): string | undefined {
  if (!value) return undefined;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/**
 * Whether a schedule input picks a time that has not passed yet.
 */
export function isFutureDateTimeLocal(value: string, now: number = Date.now()): boolean {
  const instant = fromDateTimeLocal(value);

  return instant !== undefined && new Date(instant).getTime() > now;
}

import type { SitePageSummary } from '../../../utils/types';

export type PageStatusKind = 'draft' | 'published' | 'changed';

export function getPageStatus(summary: Pick<SitePageSummary, 'status' | 'hasUnpublishedChanges'>): PageStatusKind {
  if (summary.status !== 'PUBLISHED') return 'draft';

  return summary.hasUnpublishedChanges ? 'changed' : 'published';
}

export function isSystemPage(summary: Pick<SitePageSummary, 'kind'>): boolean {
  return summary.kind !== 'CUSTOM';
}

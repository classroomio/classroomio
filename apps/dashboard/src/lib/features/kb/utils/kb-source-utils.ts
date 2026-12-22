import type { KbSourceListItem, KbSourceProvider } from './types';

export const KB_SOURCE_PROVIDER_NAMES: Record<KbSourceProvider, string> = {
  notion: 'Notion',
  confluence: 'Confluence'
};

export const KB_SOURCE_PROVIDER_GLYPHS: Record<KbSourceProvider, string> = {
  notion: 'N',
  confluence: 'C'
};

/** The space picker value meaning "create a new space named after the provider". */
export const KB_SOURCE_NEW_SPACE = 'new';

export const KB_SOURCE_COMING_SOON = ['google_drive', 'github', 'website', 'upload'] as const;

export function kbSourceProviderName(provider: KbSourceProvider): string {
  return KB_SOURCE_PROVIDER_NAMES[provider];
}

export function kbSourceProgressPercent(run: KbSourceListItem['activeRun']): number {
  if (!run || run.pagesTotal === 0) return 0;

  return Math.min(100, Math.round((run.pagesDone / run.pagesTotal) * 100));
}

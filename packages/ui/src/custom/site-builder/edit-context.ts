import { getContext, setContext } from 'svelte';
import type { Component } from 'svelte';

export type SiteNodeKind = 'section' | 'column' | 'block' | 'chrome';

/**
 * Set by the editor around a render to turn on node ids and selection affordances. A public render never sets it.
 */
export interface SiteEditContext {
  selectedId: () => string | null;
  select: (id: string | null, kind: SiteNodeKind) => void;
  hoveredId?: () => string | null;
  hover?: (id: string | null) => void;
  /** Human-readable label for a node's cap (typically translated). */
  labelFor: (kind: SiteNodeKind, id: string, type?: string) => string;
  iconFor?: (kind: SiteNodeKind, type?: string) => Component | undefined;
}

const SITE_EDIT_CONTEXT_KEY = Symbol('siteEdit');

export function setSiteEditContext(context: SiteEditContext): void {
  setContext(SITE_EDIT_CONTEXT_KEY, context);
}

export function getSiteEditContext(): SiteEditContext | null {
  return getContext<SiteEditContext | null>(SITE_EDIT_CONTEXT_KEY) ?? null;
}

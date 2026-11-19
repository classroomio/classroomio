import { getContext, setContext } from 'svelte';
import type { SiteEditorSession } from './editor-session.svelte';

const SITE_EDITOR_CONTEXT_KEY = Symbol('siteEditor');

export function setSiteEditorContext(session: SiteEditorSession): void {
  setContext(SITE_EDITOR_CONTEXT_KEY, session);
}

export function getSiteEditorContext(): SiteEditorSession {
  return getContext<SiteEditorSession>(SITE_EDITOR_CONTEXT_KEY);
}

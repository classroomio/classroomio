export const SITE_ASSISTANT_TOOLS = [
  'list_site_pages',
  'get_site_page',
  'create_site_page',
  'insert_site_blocks',
  'update_site_block',
  'remove_site_block',
  'set_site_theme',
  'update_site_page',
  'get_site_chrome',
  'set_site_chrome',
  'get_site_checks'
] as const;

export type SiteAssistantTool = (typeof SITE_ASSISTANT_TOOLS)[number];

const SITE_ASSISTANT_WRITE_TOOLS: ReadonlySet<string> = new Set<SiteAssistantTool>([
  'create_site_page',
  'insert_site_blocks',
  'update_site_block',
  'remove_site_block',
  'set_site_theme',
  'update_site_page',
  'set_site_chrome'
]);

export type SiteAssistantErrorKind = 'exhausted' | 'upgrade' | 'not_configured' | 'other';

export type SiteAssistantError = { kind: SiteAssistantErrorKind; message: string };

export function isSiteAssistantTool(name: string): name is SiteAssistantTool {
  return (SITE_ASSISTANT_TOOLS as readonly string[]).includes(name);
}

/**
 * Whether a tool call changed the site's working copy, so the editor has to reload it.
 */
export function isSiteAssistantWriteTool(name: string): boolean {
  return SITE_ASSISTANT_WRITE_TOOLS.has(name);
}

/**
 * Translation key for a tool step: `pending` while the call runs, `done` once it returned, `failed` when it errored.
 * Unknown tools share a generic label.
 */
export function siteAssistantToolLabelKey(name: string, state: 'pending' | 'done' | 'failed'): string {
  const tool = isSiteAssistantTool(name) ? name : 'unknown';

  return `site.assistant.tools.${tool}.${state}`;
}

function readErrorBody(message: string): { code?: unknown; error?: unknown } {
  try {
    const parsed: unknown = JSON.parse(message);

    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Turns a failed chat request into what the panel shows. The transport reports the API's JSON error body as the error
 * message, so the error code decides between the credits notice, the upgrade prompt and a plain message.
 */
export function parseSiteAssistantError(message: string): SiteAssistantError {
  const body = readErrorBody(message);
  const text = typeof body.error === 'string' && body.error ? body.error : message;

  if (body.code === 'TOKEN_LIMIT_REACHED') return { kind: 'exhausted', message: text };

  if (body.code === 'UPGRADE_REQUIRED') return { kind: 'upgrade', message: text };

  if (body.code === 'AI_NOT_CONFIGURED') return { kind: 'not_configured', message: text };

  return { kind: 'other', message: text };
}

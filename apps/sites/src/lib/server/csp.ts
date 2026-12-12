const EXTENSION_ENV_VARS: Record<string, string> = {
  'script-src': 'CSP_SCRIPT_SRC_DOMAINS',
  'style-src': 'CSP_STYLE_SRC_DOMAINS',
  'style-src-elem': 'CSP_STYLE_SRC_DOMAINS',
  'frame-src': 'CSP_FRAME_SRC_DOMAINS',
  'font-src': 'CSP_FONT_SRC_DOMAINS',
  'img-src': 'CSP_MEDIA_SRC_DOMAINS',
  'media-src': 'CSP_MEDIA_SRC_DOMAINS'
};

function parseDomains(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((domain) => domain.trim())
    .filter(Boolean)
    .map((domain) => (/^(https?:|data:|blob:)/.test(domain) ? domain : `https://${domain}`));
}

/**
 * Appends the operator's extra domains to the Content-Security-Policy SvelteKit built, so a prebuilt image stays
 * configurable at runtime. `ALLOWED_EXTERNAL_DOMAINS` overrides every per-directive variable, as in the dashboard.
 */
export function extendCsp(header: string, environment: Record<string, string | undefined>): string {
  const allDomains = parseDomains(environment.ALLOWED_EXTERNAL_DOMAINS);

  return header
    .split(';')
    .map((directive) => directive.trim())
    .filter(Boolean)
    .map((directive) => {
      const name = directive.split(' ')[0] ?? '';
      const variable = EXTENSION_ENV_VARS[name];
      const extra = allDomains.length > 0 ? allDomains : parseDomains(variable ? environment[variable] : undefined);

      return variable && extra.length > 0 ? `${directive} ${extra.join(' ')}` : directive;
    })
    .join('; ');
}

/**
 * The `frame-ancestors` policy: only the draft preview may be framed, and only by the dashboard origins that host the
 * editor. A second CSP header is intersected with the first, so this never loosens SvelteKit's policy.
 */
export function frameAncestorsPolicy(isPreview: boolean, previewOrigins: string[]): string {
  return isPreview ? `frame-ancestors 'self' ${previewOrigins.join(' ')}`.trim() : "frame-ancestors 'self'";
}

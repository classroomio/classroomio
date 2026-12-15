// No imports: instrument.ts loads this before Sentry starts.

/** Paths whose last segment is a credential: activity launch tokens and data export download links. */
const SECRET_PATH_SEGMENT =
  /(\/activity\/(?:player|scorm\/runtime|content)\/|\/public-api\/data-exports\/)[^/?#\s"']+/g;

/** Replaces every credential carried in a path with [REDACTED], so logs and error reports never hold one. */
export function redactSecretPaths(text: string): string {
  return text.replace(SECRET_PATH_SEGMENT, '$1[REDACTED]');
}

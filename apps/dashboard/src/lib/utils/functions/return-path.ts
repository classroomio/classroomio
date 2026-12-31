/**
 * Sends the customer back to the page they started from. Only in-app paths are accepted:
 * `//host` and `/\host` are protocol-relative URLs that would redirect off-site.
 */
export function getReturnPath(returnTo: string | null, fallbackPath: string) {
  if (!returnTo || !returnTo.startsWith('/')) return fallbackPath;
  if (returnTo.startsWith('//') || returnTo.startsWith('/\\')) return fallbackPath;

  return returnTo;
}

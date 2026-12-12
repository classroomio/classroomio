import type { ZodError } from 'zod';
import type { TSitePageDocument } from '@cio/utils/validation/site';

/**
 * Locates the first schema issue of a page draft as the block type and the prop path that failed, for example
 * `heading › level` or `form › fields › 2 › options › 1`. Empty only when the error has no issue or the issue has
 * no path.
 */
export function describeDraftIssue(document: TSitePageDocument, error: ZodError): string {
  const issue = error.issues[0];

  if (!issue) return '';

  const path = [...issue.path];
  const labels: string[] = [];
  let node: unknown = document;

  while (path.length > 0) {
    const key = path.shift()!;

    node = (node as Record<PropertyKey, unknown> | undefined)?.[key as PropertyKey];

    if (node && typeof node === 'object' && (node as { kind?: string }).kind === 'block') {
      labels.length = 0;
      labels.push((node as { type: string }).type);
    } else if (typeof key === 'number') {
      labels.push(String(key + 1));
    } else if (!['sections', 'columns', 'blocks', 'props'].includes(String(key))) {
      labels.push(String(key));
    }
  }

  return labels.join(' › ');
}

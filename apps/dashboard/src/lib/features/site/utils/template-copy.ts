import { getSiteStarterKitCopyKeys, type TSiteStarterKitId } from '@cio/utils/site-builder';
import { t } from '$lib/utils/functions/translations';

/**
 * A starter kit's sample copy in the admin's current language: translation key to resolved text. The API stores it as
 * the author's own text, so it never changes with the dashboard language afterwards.
 */
export function resolveStarterKitCopy(kitId: TSiteStarterKitId): Record<string, string> {
  return Object.fromEntries(getSiteStarterKitCopyKeys(kitId).map((key) => [key, t.get(key)]));
}

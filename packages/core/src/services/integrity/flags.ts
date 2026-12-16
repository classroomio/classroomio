import type { TIntegrityFlags } from '@cio/utils/validation/integrity';

/**
 * Total of hidden characters, look-alike characters and unusual spacing found in a check. Zero without flags.
 */
export function countIntegrityFlags(flags: TIntegrityFlags | null): number {
  if (!flags) return 0;

  return flags.hiddenCharacters.count + flags.homoglyphs.count + flags.spacing.count;
}

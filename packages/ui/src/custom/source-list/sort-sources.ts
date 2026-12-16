import type { SourceListItem } from './types';

/**
 * Sources by share of the checked text, largest first; excluded sources go last.
 */
export function sortSourcesByShare<T extends SourceListItem>(sources: T[]): T[] {
  return [...sources].sort((left, right) => {
    if (Boolean(left.excluded) !== Boolean(right.excluded)) return left.excluded ? 1 : -1;
    if (right.percent !== left.percent) return right.percent - left.percent;

    return right.matchedWords - left.matchedWords;
  });
}

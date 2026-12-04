export const BUSINESS_ITEM_IDS = ['academy', 'outcome', 'business', 'team', 'learning', 'source'] as const;
export type BusinessItemId = (typeof BUSINESS_ITEM_IDS)[number];

export const REQUIRED_BUSINESS_ITEM_IDS = ['academy', 'outcome', 'business', 'team', 'learning'] as const;

type Answered = (item: BusinessItemId) => boolean;

/** The first required card with no answer, or null when every required card is answered. */
export function firstUnansweredRequiredItem(isAnswered: Answered): BusinessItemId | null {
  return REQUIRED_BUSINESS_ITEM_IDS.find((item) => !isAnswered(item)) ?? null;
}

/** A card opens only once every required card before it is answered; an earlier card always opens. */
export function isBusinessItemLocked(item: BusinessItemId, isAnswered: Answered): boolean {
  const firstUnanswered = firstUnansweredRequiredItem(isAnswered);
  if (!firstUnanswered) return false;

  return BUSINESS_ITEM_IDS.indexOf(firstUnanswered) < BUSINESS_ITEM_IDS.indexOf(item);
}

/**
 * The card to open after `from`: the first unanswered card after it, wrapping around, that is neither skipped nor
 * locked. Empty when every remaining card is answered or skipped.
 */
export function nextBusinessItem(
  from: BusinessItemId,
  isAnswered: Answered,
  skippedItem: BusinessItemId | null = null
): BusinessItemId | '' {
  const fromIndex = BUSINESS_ITEM_IDS.indexOf(from);
  const ordered = [...BUSINESS_ITEM_IDS.slice(fromIndex + 1), ...BUSINESS_ITEM_IDS.slice(0, fromIndex + 1)];

  return (
    ordered.find((item) => item !== skippedItem && !isAnswered(item) && !isBusinessItemLocked(item, isAnswered)) ?? ''
  );
}

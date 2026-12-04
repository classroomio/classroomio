import { describe, expect, it } from 'vitest';

import {
  BUSINESS_ITEM_IDS,
  firstUnansweredRequiredItem,
  isBusinessItemLocked,
  nextBusinessItem,
  REQUIRED_BUSINESS_ITEM_IDS,
  type BusinessItemId
} from './business-items';

function answeredOnly(...answered: BusinessItemId[]) {
  const set = new Set(answered);

  return (item: BusinessItemId) => set.has(item);
}

describe('firstUnansweredRequiredItem', () => {
  it('walks the required cards in order and ignores the optional one', () => {
    expect(firstUnansweredRequiredItem(answeredOnly())).toBe('academy');
    expect(firstUnansweredRequiredItem(answeredOnly('academy', 'outcome'))).toBe('business');
    expect(firstUnansweredRequiredItem(answeredOnly('academy', 'outcome', 'business', 'learning'))).toBe('team');
  });

  it('is null once the required cards are answered, whatever the optional card holds', () => {
    expect(firstUnansweredRequiredItem(answeredOnly(...REQUIRED_BUSINESS_ITEM_IDS))).toBeNull();
    expect(firstUnansweredRequiredItem(answeredOnly(...REQUIRED_BUSINESS_ITEM_IDS, 'source'))).toBeNull();
  });
});

describe('isBusinessItemLocked', () => {
  it('locks every card after the first unanswered required one, and leaves that one open', () => {
    expect(isBusinessItemLocked('academy', answeredOnly())).toBe(false);
    expect(isBusinessItemLocked('outcome', answeredOnly())).toBe(true);
    expect(isBusinessItemLocked('source', answeredOnly())).toBe(true);

    const partial = answeredOnly('academy');

    expect(isBusinessItemLocked('academy', partial)).toBe(false);
    expect(isBusinessItemLocked('outcome', partial)).toBe(false);
    expect(isBusinessItemLocked('business', partial)).toBe(true);
    expect(isBusinessItemLocked('team', partial)).toBe(true);
    expect(isBusinessItemLocked('source', partial)).toBe(true);
  });

  it('leaves earlier cards open so a person can go back', () => {
    const isAnswered = answeredOnly('academy', 'outcome');

    expect(isBusinessItemLocked('academy', isAnswered)).toBe(false);
    expect(isBusinessItemLocked('outcome', isAnswered)).toBe(false);
    expect(isBusinessItemLocked('business', isAnswered)).toBe(false);
    expect(isBusinessItemLocked('team', isAnswered)).toBe(true);
  });

  it('never locks the optional card once every required card is answered', () => {
    expect(isBusinessItemLocked('source', answeredOnly(...REQUIRED_BUSINESS_ITEM_IDS))).toBe(false);
  });

  it('locks the optional card while a required card is unanswered', () => {
    expect(isBusinessItemLocked('source', answeredOnly('academy', 'outcome', 'business', 'team'))).toBe(true);
  });

  it('locks nothing once every required card is answered', () => {
    const isAnswered = answeredOnly(...REQUIRED_BUSINESS_ITEM_IDS);

    expect(BUSINESS_ITEM_IDS.filter((item) => isBusinessItemLocked(item, isAnswered))).toEqual([]);
  });
});

describe('nextBusinessItem', () => {
  it('moves to the next unanswered card and skips the answered ones', () => {
    expect(nextBusinessItem('academy', answeredOnly('academy'))).toBe('outcome');
    expect(nextBusinessItem('outcome', answeredOnly('academy', 'outcome', 'business'))).toBe('team');
  });

  it('never opens a card locked behind an earlier one', () => {
    expect(nextBusinessItem('team', answeredOnly('outcome', 'business', 'team'))).toBe('academy');
    expect(nextBusinessItem('learning', answeredOnly('team', 'learning'))).toBe('academy');
  });

  it('wraps around to an earlier card that became unanswered', () => {
    expect(nextBusinessItem('source', answeredOnly('outcome', 'business', 'team', 'learning'))).toBe('academy');
    expect(nextBusinessItem('learning', answeredOnly(...REQUIRED_BUSINESS_ITEM_IDS))).toBe('source');
  });

  it('skips the optional card once it is skipped', () => {
    expect(nextBusinessItem('learning', answeredOnly(...REQUIRED_BUSINESS_ITEM_IDS), 'source')).toBe('');
  });

  it('is empty when every card is answered', () => {
    expect(nextBusinessItem('academy', answeredOnly(...REQUIRED_BUSINESS_ITEM_IDS, 'source'))).toBe('');
    expect(nextBusinessItem('source', answeredOnly(...REQUIRED_BUSINESS_ITEM_IDS, 'source'))).toBe('');
  });
});

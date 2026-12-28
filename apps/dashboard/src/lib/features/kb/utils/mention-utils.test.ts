import { describe, expect, it } from 'vitest';

import { isPickingKbCommentMention } from './mention-utils';

const labels = ['Elon Gates', 'Tunde Bakare'];

describe('isPickingKbCommentMention', () => {
  it('waits while the draft ends in a query that matches a teammate', () => {
    expect(isPickingKbCommentMention('Can we check this? @El', labels)).toBe(true);
    expect(isPickingKbCommentMention('@', labels)).toBe(true);
    expect(isPickingKbCommentMention('Ping @elon g', labels)).toBe(true);
  });

  it('saves once the mention is picked', () => {
    expect(isPickingKbCommentMention('Ping @[Elon Gates](user:7ac00503-8519-43c8-a5ea-b79aeca900b1) ', labels)).toBe(
      false
    );
  });

  it('saves when the query matches nobody or there is no open mention', () => {
    expect(isPickingKbCommentMention('Ping @Elon please review this', labels)).toBe(false);
    expect(isPickingKbCommentMention('Email me at ops@acme.com', labels)).toBe(false);
    expect(isPickingKbCommentMention('Plain comment', labels)).toBe(false);
    expect(isPickingKbCommentMention('Ping @El', [])).toBe(false);
  });
});

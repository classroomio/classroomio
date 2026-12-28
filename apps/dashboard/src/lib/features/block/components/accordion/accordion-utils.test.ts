import { describe, expect, it } from 'vitest';
import { ACCORDION_MAX_ITEMS, ZAccordionBlockData } from '@cio/utils/validation/block';
import {
  addAccordionItem,
  createExampleAccordion,
  removeAccordionItem,
  setAccordionItemBody,
  setAccordionItemMedia,
  setAccordionItemTitle
} from './accordion-utils';

const EXAMPLES = [
  { title: 'What is it?', body: 'A short answer.' },
  { title: 'How does it work?', body: 'A longer answer.' }
];

describe('accordion utils', () => {
  it('creates a valid example accordion with one item per example', () => {
    const accordion = createExampleAccordion(EXAMPLES);

    expect(accordion.items.map((item) => item.title)).toEqual(['What is it?', 'How does it work?']);
    expect(ZAccordionBlockData.safeParse(accordion).success).toBe(true);
  });

  it('edits only the targeted item', () => {
    const accordion = createExampleAccordion(EXAMPLES);
    const [first, second] = accordion.items;
    const edited = setAccordionItemBody(setAccordionItemTitle(accordion, first.id, 'Why?'), first.id, 'Because.');

    expect(edited.items[0]).toEqual({ id: first.id, title: 'Why?', body: 'Because.' });
    expect(edited.items[1]).toEqual(second);
  });

  it('adds a titled item with no text and stops at the maximum', () => {
    const accordion = addAccordionItem(createExampleAccordion(EXAMPLES), 'New item');

    expect(accordion.items.at(-1)).toMatchObject({ title: 'New item', body: '' });

    let full = accordion;
    while (full.items.length < ACCORDION_MAX_ITEMS) full = addAccordionItem(full, 'New item');

    expect(ZAccordionBlockData.safeParse(full).success).toBe(true);
    expect(addAccordionItem(full, 'New item')).toBe(full);
  });

  it('removes an item but never the last one', () => {
    const accordion = createExampleAccordion(EXAMPLES);
    const single = removeAccordionItem(accordion, accordion.items[0].id);

    expect(single.items.map((item) => item.title)).toEqual(['How does it work?']);
    expect(removeAccordionItem(single, single.items[0].id)).toBe(single);
  });

  it('sets, replaces and clears the one image or video of an item without touching the others', () => {
    const accordion = createExampleAccordion(EXAMPLES);
    const [first, second] = accordion.items;
    const withImage = setAccordionItemMedia(accordion, first.id, {
      kind: 'image',
      data: { url: 'https://example.com/a.png' }
    });
    const withVideo = setAccordionItemMedia(withImage, first.id, {
      kind: 'video',
      data: { type: 'youtube', link: 'https://youtu.be/x' }
    });
    const cleared = setAccordionItemMedia(withVideo, first.id, null);

    expect(withImage.items[0].media).toEqual({ kind: 'image', data: { url: 'https://example.com/a.png' } });
    expect(withVideo.items[0].media?.kind).toBe('video');
    expect(ZAccordionBlockData.safeParse(withVideo).success).toBe(true);
    expect('media' in cleared.items[0]).toBe(false);
    expect(cleared.items[1]).toEqual(second);
  });
});

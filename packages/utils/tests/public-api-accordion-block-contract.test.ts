import { describe, expect, it } from 'vitest';

import {
  ZPublicApiCreateLessonBlock,
  ZPublicApiUpdateLessonBlock,
  lessonBlockResponseData
} from '../src/validation/public-api';

const accordion = { items: [{ id: 'a', title: 'What is it?', body: 'A short answer.' }] };

describe('public API accordion block', () => {
  it('takes the items under the accordion key on create and update', () => {
    expect(ZPublicApiCreateLessonBlock.safeParse({ type: 'accordion', accordion }).success).toBe(true);
    expect(ZPublicApiCreateLessonBlock.safeParse({ type: 'accordion' }).success).toBe(false);
    expect(ZPublicApiUpdateLessonBlock.parse({ expectedVersion: 1, accordion }).accordion).toEqual(accordion);
  });

  it('accepts only https images', () => {
    const withImage = (url: string) => ({
      type: 'accordion',
      accordion: { items: [{ ...accordion.items[0], image: { url } }] }
    });

    expect(ZPublicApiCreateLessonBlock.safeParse(withImage('https://example.com/a.png')).success).toBe(true);
    expect(ZPublicApiCreateLessonBlock.safeParse(withImage('http://example.com/a.png')).success).toBe(false);
  });

  it('returns the playback URL of an item video', () => {
    const video = { type: 'upload', link: '', playbackUrl: 'https://signed.example.com/v.m3u8' };
    const data = { items: [{ ...accordion.items[0], media: { kind: 'video', data: video } }] };

    expect(lessonBlockResponseData.accordion.parse(data).items[0].media?.data).toMatchObject(video);
  });
});

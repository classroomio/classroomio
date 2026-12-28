import { describe, expect, it } from 'vitest';

import { getBlockAgentAuthoring } from '../src/validation/block';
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

  it('accepts a video or an image on an item, not both', () => {
    const video = { type: 'youtube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };
    const image = { url: 'https://example.com/a.png' };
    const accepts = (media: Record<string, unknown>) =>
      ZPublicApiUpdateLessonBlock.safeParse({
        expectedVersion: 1,
        accordion: { items: [{ ...accordion.items[0], ...media }] }
      }).success;

    expect(accepts({ video })).toBe(true);
    expect(accepts({ video: null })).toBe(true);
    expect(accepts({ video: null, image })).toBe(true);
    expect(accepts({ video, image })).toBe(false);
    expect(accepts({ video, keepImage: true })).toBe(false);
  });

  it('applies the same video rules to a tab', () => {
    const video = { type: 'vimeo', link: 'https://vimeo.com/76979871' };
    const withTab = (media: Record<string, unknown>) => ({
      type: 'tabs',
      tabs: { align: 'left', tabs: [{ id: 'a', name: 'Watch', note: '', ...media }] }
    });

    expect(ZPublicApiCreateLessonBlock.parse(withTab({ video }))).toMatchObject(withTab({ video }));
    expect(ZPublicApiCreateLessonBlock.safeParse(withTab({ video, keepImage: true })).success).toBe(false);
  });

  it('still rejects repeated item ids', () => {
    const items = [accordion.items[0], accordion.items[0]];

    expect(ZPublicApiCreateLessonBlock.safeParse({ type: 'accordion', accordion: { items } }).success).toBe(false);
  });

  it('sets, keeps and removes an item video', () => {
    const { fromInput } = getBlockAgentAuthoring('accordion')!;
    const video = { type: 'youtube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };
    const item = accordion.items[0];
    const stored = { items: [{ ...item, media: { kind: 'video', data: video } }] };

    expect(fromInput({ items: [{ ...item, video }] }, null)).toEqual(stored);
    expect(fromInput(accordion, stored)).toEqual(stored);
    expect(fromInput({ items: [{ ...item, video: null }] }, stored)).toEqual(accordion);
  });

  it('keeps video off the assistant input', () => {
    const { inputSchema } = getBlockAgentAuthoring('accordion')!;
    const video = { type: 'youtube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };

    expect(inputSchema.parse({ items: [{ ...accordion.items[0], video }] })).toEqual(accordion);
  });

  it('returns the playback URL of an item video', () => {
    const video = { type: 'upload', link: '', playbackUrl: 'https://signed.example.com/v.m3u8' };
    const data = { items: [{ ...accordion.items[0], media: { kind: 'video', data: video } }] };

    expect(lessonBlockResponseData.accordion.parse(data).items[0].media?.data).toMatchObject(video);
  });
});

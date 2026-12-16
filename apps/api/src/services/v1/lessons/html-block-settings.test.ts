import { describe, expect, it } from 'vitest';

import { ZHtmlBlockData } from '@cio/utils/validation/block';
import { ZPublicApiCreateLessonBlock, ZPublicApiUpdateLessonBlock } from '@cio/utils/validation/public-api';

import { toHtmlBlockData } from './html-block-settings';

const PAGE = { name: 'quiz.html', assetId: '7f3c6c2e-3a7b-4d5e-9f10-1a2b3c4d5e6f', size: 120 };
const REQUEST = { name: 'quiz.html', html: '<!doctype html><p>Quiz</p>' };

describe('toHtmlBlockData', () => {
  it('leaves immediate interaction unset on a new block when the request does not set it', () => {
    expect(toHtmlBlockData(PAGE, REQUEST)).toEqual(PAGE);
  });

  it('stores immediate interaction from the request', () => {
    expect(toHtmlBlockData(PAGE, { ...REQUEST, immediateInteraction: true })).toEqual({
      ...PAGE,
      immediateInteraction: true
    });
  });

  it('keeps the replaced block settings when an update leaves them out', () => {
    const current = { width: 60, height: 300, immediateInteraction: true };

    expect(toHtmlBlockData(PAGE, REQUEST, current)).toEqual({ ...PAGE, ...current });
  });

  it('lets an update turn immediate interaction off', () => {
    const current = { immediateInteraction: true };

    expect(toHtmlBlockData(PAGE, { ...REQUEST, immediateInteraction: false }, current)).toEqual({
      ...PAGE,
      immediateInteraction: false
    });
  });
});

describe('immediate interaction contracts', () => {
  it('is accepted by the stored block and the public API', () => {
    const html = { ...REQUEST, immediateInteraction: true };

    expect(ZHtmlBlockData.parse({ ...PAGE, immediateInteraction: true }).immediateInteraction).toBe(true);
    expect(ZPublicApiCreateLessonBlock.parse({ type: 'html', html })).toMatchObject({ html });
    expect(ZPublicApiUpdateLessonBlock.parse({ html, expectedVersion: 1 })).toMatchObject({ html });
  });
});

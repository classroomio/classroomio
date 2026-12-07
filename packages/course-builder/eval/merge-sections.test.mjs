import { describe, expect, it } from 'vitest';

import { mergedReport } from './merge-sections.mjs';

const image = { type: 'image', url: 'https://x.test/a.png', alt: '' };
const text = { type: 'text', html: '<p>x</p>', citations: [] };

function section(key, lessonTitle, blocks) {
  return { key, title: key, lessons: [{ key: `${key}-1`, title: lessonTitle, blocks }], check: [] };
}

describe('mergedReport', () => {
  it('replaces the rewritten sections contributions so an identical rewrite adds nothing', () => {
    const saved = {
      course: { sections: [section('S1', 'Add a meter', [image, image, text]), section('S2', 'Billing', [text])] },
      gaps: [
        { topic: 'Add a meter', detail: 'old gap' },
        { topic: 'Billing', detail: 'kept gap' }
      ],
      stats: { uncitedParagraphs: 3, skippedMedia: 1, images: 2, videos: 0, droppedQuestions: 1 }
    };
    const rewritten = {
      course: { sections: [section('S1', 'Add a meter', [image, text])] },
      gaps: [{ topic: 'Add a meter', detail: 'new gap' }]
    };
    const merged = { sections: [rewritten.course.sections[0], saved.course.sections[1]] };
    const report = mergedReport(saved, rewritten, merged, new Set(['S1']));

    expect(report.gaps).toEqual([
      { topic: 'Billing', detail: 'kept gap' },
      { topic: 'Add a meter', detail: 'new gap' }
    ]);
    expect(report.stats).toEqual({
      uncitedParagraphs: null,
      skippedMedia: null,
      images: 1,
      videos: 0,
      droppedQuestions: null
    });
    expect(mergedReport({ ...saved, ...report, course: merged }, rewritten, merged, new Set(['S1']))).toEqual(report);
  });
});

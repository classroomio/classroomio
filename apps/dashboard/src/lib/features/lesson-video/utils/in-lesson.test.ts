import { describe, expect, it } from 'vitest';

import { lessonVideoInLesson, lessonVideoToOpen } from './in-lesson';

describe('the video that Video Maker opens', () => {
  it.each([
    [[], 'en'],
    [['da', 'en'], 'en'],
    [['da'], 'da']
  ])('for a lesson that shows %j is the one in %s', (blockLanguages, language) => {
    expect(lessonVideoToOpen(blockLanguages)).toBe(language);
  });
});

describe('lesson video in-lesson state', () => {
  it('is in the lesson when the lesson holds a block for the video language', () => {
    expect(
      lessonVideoInLesson({ blockLanguages: ['en'], language: 'en', videoExists: true, readInLesson: false })
    ).toBe(true);
  });

  it('is not in the lesson for a block that holds another language', () => {
    expect(lessonVideoInLesson({ blockLanguages: ['fr'], language: 'en', videoExists: true, readInLesson: true })).toBe(
      false
    );
  });

  it('is not in the lesson when the lesson has a block but the video behind it is gone', () => {
    expect(
      lessonVideoInLesson({ blockLanguages: ['en'], language: 'en', videoExists: false, readInLesson: true })
    ).toBe(false);
  });

  it('falls back to what the video read says when the page passes no block list', () => {
    expect(
      lessonVideoInLesson({ blockLanguages: undefined, language: 'en', videoExists: true, readInLesson: true })
    ).toBe(true);
    expect(
      lessonVideoInLesson({ blockLanguages: undefined, language: 'en', videoExists: true, readInLesson: false })
    ).toBe(false);
  });
});

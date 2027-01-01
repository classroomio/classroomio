import { ErrorCodes } from '@cio/utils/errors';
import { PLAN_NAMES } from '@cio/utils/plans';
import { describe, expect, it } from 'vitest';

import type { NormalizedApiError } from '$lib/utils/services/api/errors';

import { formatVideoTime, pickSuggestions, toFailure, getMonthNotice, getVideoOffer } from './dig-deeper-utils';

const scenes = [
  { index: 0, title: 'Leaves', questions: ['Why green?', 'What is light?', 'What is a leaf?', 'What is a cell?'] },
  { index: 1, title: 'Roots', questions: ['What do roots do?'] }
];

const errorWith = (code: string) => ({ message: 'x', code }) as NormalizedApiError;

const TRANSLATIONS = import.meta.glob<typeof import('$lib/utils/translations/en.json')>(
  '/src/lib/utils/translations/*.json',
  { eager: true }
);

describe('pickSuggestions', () => {
  it('offers at most three questions of the scene the student stopped at', () => {
    expect(pickSuggestions(scenes, 0, [])).toEqual({
      questions: ['Why green?', 'What is light?', 'What is a leaf?'],
      isFromScene: true
    });
  });

  it('leaves out questions the student already asked', () => {
    const { questions } = pickSuggestions(scenes, 0, [{ question: 'why GREEN?' }]);

    expect(questions).toEqual(['What is light?', 'What is a leaf?', 'What is a cell?']);
  });

  it('fills up from the rest of the lesson when the scene has too few', () => {
    expect(pickSuggestions(scenes, 1, [])).toEqual({
      questions: ['What do roots do?', 'Why green?', 'What is light?'],
      isFromScene: false
    });
  });

  it('offers a question once when several scenes have it', () => {
    const repeated = [
      { index: 0, title: 'Leaves', questions: ['Why green?', 'why green?'] },
      { index: 1, title: 'Roots', questions: ['Why Green?', 'What do roots do?'] }
    ];

    expect(pickSuggestions(repeated, 0, []).questions).toEqual(['Why green?', 'What do roots do?']);
  });
});

describe('toFailure', () => {
  it('tells the limits and the switch apart from a failed call', () => {
    expect(toFailure(errorWith(ErrorCodes.LESSON_VIDEO_QUESTION_LIMIT), 'answer')).toBe('limit');
    expect(toFailure(errorWith(ErrorCodes.LESSON_VIDEO_UNANSWERED_LIMIT), 'answer')).toBe('unanswered_limit');
    expect(toFailure(errorWith(ErrorCodes.LESSON_VIDEO_QUESTION_ORGANIZATION_LIMIT), 'answer')).toBe(
      'organization_limit'
    );
    expect(toFailure(errorWith(ErrorCodes.LESSON_VIDEO_QUESTION_ORGANIZATION_LIMIT), 'video')).toBe(
      'organization_video_limit'
    );
    expect(toFailure(errorWith(ErrorCodes.LESSON_VIDEO_QUESTIONS_OFF), 'answer')).toBe('off');
    expect(toFailure(errorWith(ErrorCodes.INTERNAL_ERROR), 'video')).toBe('video');
  });
});

describe('getMonthNotice', () => {
  const limits = { answers: 10, unanswered: 10, videos: 3 };
  const used = { answers: 9, unanswered: 9, videos: 2 };
  const month = { isIncluded: true, used, limits, resetsAt: '2027-01-01T00:00:00.000Z' };

  it.each([
    ['nothing used up', true, month, null],
    ['answers used up', true, { ...month, used: { ...used, answers: 10 } }, 'answers_used_up'],
    ['unanswered questions used up', true, { ...month, used: { ...used, unanswered: 10 } }, 'answers_used_up'],
    ['follow-up videos used up', true, { ...month, used: { ...used, videos: 3 } }, 'videos_used_up'],
    ['used up while it is switched off', false, { ...month, used: { ...used, videos: 3 } }, null],
    ['a plan without it', false, { ...month, isIncluded: false }, 'not_included']
  ] as const)('%s', (_, enabled, shownMonth, notice) => {
    expect(getMonthNotice({ enabled, month: shownMonth })).toBe(notice);
  });
});

describe('the texts a student sees', () => {
  it.each(Object.entries(TRANSLATIONS))('name no plan in %s', (_, translation) => {
    const texts = Object.values(translation.default.lesson_video.dig_deeper.failure).join(' ');

    for (const planName of Object.values(PLAN_NAMES)) expect(texts).not.toContain(planName);
    expect(texts).not.toMatch(/upgrade/i);
  });
});

describe('formatVideoTime', () => {
  it('writes minutes and seconds', () => {
    expect(formatVideoTime(9_370)).toBe('0:09');
    expect(formatVideoTime(125_000)).toBe('2:05');
  });
});

describe('getVideoOffer', () => {
  const canStillAsk = { canAsk: true, videosLeft: 2, hasAccountVideos: true };

  it.each([
    ['the lesson has more to tell', { hasVideo: false, canExplain: true }, canStillAsk, 'offered'],
    ['a video could only repeat the answer', { hasVideo: false, canExplain: false }, canStillAsk, 'none'],
    [
      'nothing to add and no videos left',
      { hasVideo: false, canExplain: false },
      { ...canStillAsk, videosLeft: 0 },
      'none'
    ],
    ['no videos left', { hasVideo: false, canExplain: true }, { ...canStillAsk, videosLeft: 0 }, 'used_up'],
    [
      'no videos left in the account',
      { hasVideo: false, canExplain: true },
      { ...canStillAsk, hasAccountVideos: false },
      'account_used_up'
    ],
    ['questions switched off', { hasVideo: false, canExplain: true }, { ...canStillAsk, canAsk: false }, 'none'],
    [
      'the video is made',
      { hasVideo: true, canExplain: true },
      { canAsk: false, videosLeft: 0, hasAccountVideos: false },
      'offered'
    ]
  ] as const)('%s', (_, question, left, offer) => {
    expect(getVideoOffer(question, left)).toBe(offer);
  });
});

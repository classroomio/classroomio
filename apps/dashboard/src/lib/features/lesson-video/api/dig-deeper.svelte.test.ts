import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DigDeeperQuestion } from '../utils/dig-deeper-types';

const openVideo = vi.hoisted(() => vi.fn());
const askQuestion = vi.hoisted(() => vi.fn());

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: vi.fn(), success: vi.fn() } }));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));
vi.mock('$lib/utils/services/api', async () => {
  const base = await vi.importActual<typeof import('$lib/utils/services/api/base.svelte')>(
    '$lib/utils/services/api/base.svelte'
  );
  const digDeeper = { questions: { $post: askQuestion, ':questionId': { video: { $post: openVideo } } } };

  return {
    ...base,
    classroomio: { course: { ':courseId': { lesson: { ':lessonId': { 'dig-deeper': digDeeper } } } } }
  };
});

import { DigDeeperApi } from './dig-deeper.svelte';

const question = { id: 'question-1', question: 'Why are leaves green?', hasVideo: false } as DigDeeperQuestion;
const left = { answers: 39, videos: 4 };

function digDeeperWithQuestion() {
  const digDeeper = new DigDeeperApi({ courseId: 'course-1', lessonId: 'lesson-1' }, 'en');
  digDeeper.state = { left, questions: [question] } as unknown as DigDeeperApi['state'];

  return digDeeper;
}

function madeVideo() {
  return new Response(JSON.stringify({ success: true, data: { videoId: 'video-1', left } }));
}

describe('DigDeeperApi.openFollowUp', () => {
  beforeEach(() => {
    openVideo.mockReset();
  });

  it('opens the player when the follow-up is ready', async () => {
    openVideo.mockResolvedValue(madeVideo());
    const digDeeper = digDeeperWithQuestion();
    const isOpen = await digDeeper.openFollowUp(question);

    expect(isOpen).toBe(true);
    expect(digDeeper.opened).toMatchObject({ videoId: 'video-1', title: question.question });
  });

  it('keeps the player closed and lists the follow-up when the student went back while it was drawn', async () => {
    let finish!: (response: Response) => void;
    openVideo.mockReturnValue(new Promise<Response>((resolve) => (finish = resolve)));
    const digDeeper = digDeeperWithQuestion();
    const opening = digDeeper.openFollowUp(question);
    digDeeper.closeFollowUp();
    finish(madeVideo());
    const isOpen = await opening;

    expect(isOpen).toBe(false);
    expect(digDeeper.opened).toBeNull();
    expect(digDeeper.state?.questions[0]?.hasVideo).toBe(true);
  });

  it('opens the second try when the first, left one fails', async () => {
    let failFirst!: (response: Response) => void;
    openVideo.mockReturnValueOnce(new Promise<Response>((resolve) => (failFirst = resolve)));
    openVideo.mockResolvedValueOnce(madeVideo());
    const digDeeper = digDeeperWithQuestion();
    const first = digDeeper.openFollowUp(question);
    digDeeper.closeFollowUp();
    const second = digDeeper.openFollowUp(question);
    failFirst(new Response(JSON.stringify({ success: false, error: 'down' }), { status: 503 }));

    expect(await first).toBe(false);
    expect(await second).toBe(true);
    expect(digDeeper.failure).toBeNull();
    expect(digDeeper.opened).toMatchObject({ videoId: 'video-1' });
  });
});

describe('DigDeeperApi.ask', () => {
  it('only lists an answer that arrives after the student started over', async () => {
    let answer!: (response: Response) => void;
    askQuestion.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    const digDeeper = digDeeperWithQuestion();
    const moment = { timeMs: 0, sceneIndex: 0, sceneTitle: '', segmentIndex: 0, sentence: '', ended: false };
    const asking = digDeeper.ask('What is light?', moment);
    digDeeper.startOver();
    const answered = { id: 'question-2', question: 'What is light?' };
    answer(new Response(JSON.stringify({ success: true, data: { question: answered, left } })));

    expect(await asking).toBe(false);
    expect(digDeeper.step).toBe('ask');
    expect(digDeeper.current).toBeNull();
    expect(digDeeper.state?.questions.map(({ id }) => id)).toEqual(['question-2', 'question-1']);
  });
});

describe('DigDeeperApi after a refusal', () => {
  const refusedWith = (code: string, status: number) =>
    new Response(JSON.stringify({ success: false, error: 'refused', code }), { status });

  it('offers no more videos once the account has used them up', async () => {
    openVideo.mockResolvedValue(refusedWith('LESSON_VIDEO_QUESTION_ORGANIZATION_LIMIT', 429));
    const digDeeper = digDeeperWithQuestion();
    await digDeeper.openFollowUp(question);

    expect(digDeeper.failure).toBe('organization_video_limit');
    digDeeper.startOver();
    expect(digDeeper.state?.left.hasAccountVideos).toBe(false);
  });

  it('takes no more questions once they are not available', async () => {
    askQuestion.mockResolvedValue(refusedWith('LESSON_VIDEO_QUESTIONS_OFF', 403));
    const digDeeper = digDeeperWithQuestion();
    await digDeeper.ask('Why?', {
      timeMs: 0,
      sceneIndex: 0,
      sceneTitle: '',
      segmentIndex: 0,
      sentence: '',
      ended: false
    });

    expect(digDeeper.failure).toBe('off');
    digDeeper.startOver();
    expect(digDeeper.state?.canAsk).toBe(false);
  });
});

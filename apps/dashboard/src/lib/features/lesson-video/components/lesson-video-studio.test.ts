// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte/svelte5';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({
  LESSON_VIDEO_STREAM_ENDED: 'LESSON_VIDEO_STREAM_ENDED',
  readLessonVideo: vi.fn(),
  generateLessonVideo: vi.fn(),
  fetchLessonVideoEditToken: vi.fn(async (): Promise<object | null> => null),
  addLessonVideoStudioVoice: vi.fn(),
  attachLessonVideoToLesson: vi.fn(),
  saveLessonVideoSettings: vi.fn(),
  setLessonVideoPublished: vi.fn()
}));

const passthrough = vi.hoisted(
  () => (anchor: unknown, props: { children?: (anchor: unknown) => void }) => props.children?.(anchor)
);

const picker = vi.hoisted(() => vi.fn());

vi.mock('@cio/ui/base/dialog', async () => ({
  Root: (await import('./test-dialog-root.svelte')).default,
  Content: passthrough,
  Header: passthrough,
  Title: passthrough,
  Description: passthrough,
  Footer: passthrough
}));
type VoiceSwitch = { checked: boolean; disabled: boolean; onCheckedChange: (enabled: boolean) => Promise<void> };
const shown = vi.hoisted(() => ({ voiceSwitch: null as unknown }));
const voiceSwitch = () => shown.voiceSwitch as VoiceSwitch;

vi.mock('@cio/ui/base/switch', () => ({ Switch: (_anchor: unknown, props: unknown) => (shown.voiceSwitch = props) }));
vi.mock('$features/block/components/image/image-picker.svelte', () => ({ default: picker }));
vi.mock('../utils/client', () => client);
const loader = vi.hoisted(() => ({
  loadLessonVideoPlayer: vi.fn(),
  studioShowsHostSettings: vi.fn(),
  studioShowsMaking: vi.fn()
}));
vi.mock('../utils/player-loader', () => loader);
vi.mock('../utils/in-flight', () => ({ watchRequestsInFlight: vi.fn(() => () => undefined) }));
vi.mock('$lib/utils/services/api', () => ({ classroomio: {} }));
vi.mock('$lib/utils/store/limit-reached', () => ({ openLimitReachedPrompt: vi.fn() }));
vi.mock('$features/ui/snackbar/store', () => ({
  snackbar: { error: vi.fn(), success: vi.fn() },
  snackbarMovesToBottom: { set: vi.fn() }
}));
vi.mock('$lib/utils/functions/translations', () => {
  const translate = (key: string) => key;

  return {
    locale: {
      subscribe: (run: (value: string) => void) => {
        run('en');

        return () => {};
      }
    },
    t: Object.assign(translate, {
      get: translate,
      subscribe: (run: (value: typeof translate) => void) => {
        run(translate);

        return () => {};
      }
    })
  };
});

import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
import { snackbar } from '$features/ui/snackbar/store';
import LessonVideoStudio from './lesson-video-studio.svelte';

const publishedVideo = {
  state: 'ready',
  video: {
    videoId: 'video-1',
    language: 'en',
    playerOrigin: 'http://127.0.0.1:4100',
    status: 'published',
    theme: 'sketch',
    voice: true,
    inLesson: true,
    playback: { token: 'token-1' }
  }
};

function renderStudio() {
  const onVideoChange = vi.fn();
  const { component } = render(LessonVideoStudio, {
    props: { courseId: 'course-1', lessonId: 'lesson-1', lessonTitle: 'A lesson about Kenya', onVideoChange }
  });

  return { studio: component, onVideoChange };
}

beforeEach(() => {
  loader.loadLessonVideoPlayer.mockResolvedValue(undefined);
  loader.studioShowsHostSettings.mockReturnValue(true);
  loader.studioShowsMaking.mockReturnValue(false);
});

describe('beside a studio of an older service, the voice switch of a video the browser reads', () => {
  const studioElement = () => document.querySelector('cio-lesson-video-studio');

  beforeEach(async () => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
    loader.studioShowsHostSettings.mockReturnValue(false);
    client.readLessonVideo.mockResolvedValue({
      ...publishedVideo,
      video: { ...publishedVideo.video, voice: false }
    });
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(studioElement()?.getAttribute('voice')).toBe('browser'));
  });

  it('asks for no voice by opening the studio', () => {
    expect(voiceSwitch().checked).toBe(false);
    expect(client.addLessonVideoStudioVoice).not.toHaveBeenCalled();
  });

  it('asks for the voice of the video on screen, and plays it once it is there', async () => {
    let finishVoice = (_result: unknown) => {};
    client.addLessonVideoStudioVoice.mockReturnValue(new Promise((resolve) => (finishVoice = resolve)));

    const turnedOn = voiceSwitch().onCheckedChange(true);
    await screen.findByText('lesson_video.state.adding_voice');

    expect(client.addLessonVideoStudioVoice).toHaveBeenCalledWith('course-1', 'lesson-1', 'en', 'video-1');
    expect(voiceSwitch().disabled).toBe(true);
    expect(studioElement()?.getAttribute('voice')).toBe('browser');

    finishVoice({ ok: true, token: 'token-2' });
    await turnedOn;

    expect(voiceSwitch().checked).toBe(true);
    expect(voiceSwitch().disabled).toBe(false);
    expect(studioElement()?.getAttribute('voice')).toBe('cloud');
    expect(studioElement()?.getAttribute('token')).toBe('token-2');
  });

  it("keeps the browser's voice and says so when it fails", async () => {
    client.addLessonVideoStudioVoice.mockResolvedValue({ ok: false, error: 'no voice' });

    await voiceSwitch().onCheckedChange(true);

    expect(snackbar.error).toHaveBeenCalledWith('no voice');
    expect(voiceSwitch().checked).toBe(false);
    expect(studioElement()?.getAttribute('voice')).toBe('browser');
    expect(studioElement()?.getAttribute('token')).toBe('token-1');
  });

  it('offers more credits when there are none left', async () => {
    client.addLessonVideoStudioVoice.mockResolvedValue({ ok: false, error: 'none', code: 'TOKEN_LIMIT_REACHED' });

    await voiceSwitch().onCheckedChange(true);

    expect(openLimitReachedPrompt).toHaveBeenCalledWith('aiTokens');
    expect(voiceSwitch().checked).toBe(false);
  });

  it('saves only the setting when it is turned off', async () => {
    client.saveLessonVideoSettings.mockResolvedValue({ ok: true });

    await voiceSwitch().onCheckedChange(false);

    expect(client.addLessonVideoStudioVoice).not.toHaveBeenCalled();
    expect(client.saveLessonVideoSettings).toHaveBeenCalledWith(
      'course-1',
      'lesson-1',
      { voice: false },
      'en',
      'video-1'
    );
  });
});

describe('lesson video studio opened from a block', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
    client.readLessonVideo.mockImplementation(async (_course: string, _lesson: string, language: string) => ({
      ...publishedVideo,
      video: { ...publishedVideo.video, language }
    }));
    client.generateLessonVideo.mockResolvedValue({ ok: true });
  });

  it("opens on the block's language without making a video", async () => {
    const { studio } = renderStudio();

    studio.openVideo('es');

    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    expect(client.readLessonVideo).toHaveBeenCalledWith('course-1', 'lesson-1', 'es', undefined);
    expect(document.querySelector('cio-lesson-video-studio')?.getAttribute('token')).toBe('token-1');
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
  });

  it('asks the studio for its look menu, and saves the look it reports as it is', async () => {
    client.saveLessonVideoSettings.mockResolvedValue({ ok: true });
    const { studio } = renderStudio();
    studio.openVideo('es');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    const element = document.querySelector('cio-lesson-video-studio')!;

    expect(element.hasAttribute('look-menu')).toBe(true);
    expect(element.getAttribute('theme')).toBe('sketch');

    await waitFor(() => expect(client.fetchLessonVideoEditToken).toHaveBeenCalled());
    element.dispatchEvent(
      new CustomEvent('cio-studio-action', { bubbles: true, detail: { action: 'look', theme: 'paper.garden' } })
    );

    await waitFor(() =>
      expect(client.saveLessonVideoSettings).toHaveBeenCalledWith(
        'course-1',
        'lesson-1',
        { theme: 'paper.garden' },
        'es',
        'video-1'
      )
    );
    expect(element.getAttribute('theme')).toBe('paper.garden');
  });

  it('names no look for a language without a video, after showing a video that has one', async () => {
    const { studio } = renderStudio();
    studio.openVideo('es');
    await waitFor(() =>
      expect(document.querySelector('cio-lesson-video-studio')?.getAttribute('theme')).toBe('sketch')
    );
    const sendAction = (action: string) =>
      document
        .querySelector('cio-lesson-video-studio')!
        .dispatchEvent(new CustomEvent('cio-studio-action', { bubbles: true, detail: { action } }));
    sendAction('close');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).toBeNull());

    client.readLessonVideo.mockResolvedValue({ state: 'missing', playerOrigin: 'http://127.0.0.1:4100' });
    studio.openVideo('fr');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    expect(document.querySelector('cio-lesson-video-studio')?.hasAttribute('theme')).toBe(false);

    sendAction('generate');
    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalled());
    expect(client.generateLessonVideo.mock.calls[0][2]).toMatchObject({ language: 'fr', theme: undefined });
  });

  it('asks before regenerating, and cancelling leaves the studio closed', async () => {
    const { studio } = renderStudio();

    studio.askToRegenerate('es');
    await fireEvent.click(await screen.findByText('lesson_video.action.cancel'));

    expect(client.readLessonVideo).not.toHaveBeenCalled();
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
  });

  it("makes one new video in the block's language and look once confirmed", async () => {
    const { studio } = renderStudio();

    studio.askToRegenerate('es');
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));

    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(1));
    expect(client.generateLessonVideo).toHaveBeenCalledWith(
      'course-1',
      'lesson-1',
      expect.objectContaining({ language: 'es', theme: 'sketch', force: true })
    );
  });

  it('publishes from the block without opening, and tells the lesson', async () => {
    client.setLessonVideoPublished.mockResolvedValue({ ok: true, status: 'published', token: 'token-2' });
    const { studio, onVideoChange } = renderStudio();

    await studio.changePublished('es', 'approve', 'video-1');

    expect(client.setLessonVideoPublished).toHaveBeenCalledWith('course-1', 'lesson-1', 'approve', 'es', 'video-1');
    expect(onVideoChange).toHaveBeenCalledTimes(1);
    expect(onVideoChange).toHaveBeenCalledWith({ videoId: 'video-1', status: 'published', token: 'token-2' });
    expect(client.readLessonVideo).not.toHaveBeenCalled();
  });

  it('unpublishes the video on screen, by name', async () => {
    client.setLessonVideoPublished.mockResolvedValue({ ok: true, status: 'draft', token: 'token-2' });
    const { studio } = renderStudio();

    studio.openVideo('en');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    document
      .querySelector('cio-lesson-video-studio')
      ?.dispatchEvent(new CustomEvent('cio-studio-action', { detail: { action: 'unpublish' } }));

    expect(client.setLessonVideoPublished).toHaveBeenCalledWith('course-1', 'lesson-1', 'unpublish', 'en', 'video-1');
  });

  it('drops the answer for a language the teacher has left', async () => {
    let answerEnglish = (_video: unknown) => {};
    client.readLessonVideo.mockImplementation((_course: string, _lesson: string, language: string) =>
      language === 'en' ? new Promise((resolve) => (answerEnglish = resolve)) : Promise.resolve(publishedVideo)
    );
    const { studio } = renderStudio();

    studio.openVideo('en');
    await waitFor(() => expect(client.readLessonVideo).toHaveBeenCalledTimes(1));
    await fireEvent.click(screen.getByLabelText('lesson_video.dig_deeper.back'));
    studio.openVideo('es');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    answerEnglish({ ...publishedVideo, video: { ...publishedVideo.video, playback: { token: 'english' } } });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(document.querySelector('cio-lesson-video-studio')?.getAttribute('token')).toBe('token-1');
  });

  it('tells the lesson to read the video again when it closes', async () => {
    const { studio, onVideoChange } = renderStudio();

    studio.openVideo('en');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    expect(onVideoChange).not.toHaveBeenCalled();

    document
      .querySelector('cio-lesson-video-studio')
      ?.dispatchEvent(new CustomEvent('cio-studio-action', { detail: { action: 'close' } }));

    expect(onVideoChange).toHaveBeenCalledTimes(1);
  });

  it('leaves every control to the one row of the studio', async () => {
    const { studio } = renderStudio();

    studio.openVideo('en');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());

    const element = document.querySelector('cio-lesson-video-studio')!;
    await waitFor(() => expect(screen.queryByLabelText('lesson_video.dig_deeper.back')).toBeNull());
    expect(element.hasAttribute('host-settings')).toBe(true);
    expect(element.getAttribute('lesson-title')).toBe('A lesson about Kenya');
    expect(element.getAttribute('status')).toBe('published');
    expect(screen.queryByText('A lesson about Kenya')).toBeNull();
    expect(screen.queryByText('lesson_video.studio.voice')).toBeNull();
    expect(screen.queryByText('lesson_video.action.regenerate')).toBeNull();
  });

  it('keeps Studio voice and Regenerate beside a studio that does not have them', async () => {
    loader.studioShowsHostSettings.mockReturnValue(false);
    const { studio } = renderStudio();

    studio.openVideo('en');

    await screen.findByText('lesson_video.studio.voice');
    expect(screen.getByText('lesson_video.action.regenerate')).toBeTruthy();
    expect(screen.queryByLabelText('lesson_video.dig_deeper.back')).toBeNull();
  });

  it("adds the voice the studio's menu asks for, and tells the studio while it waits", async () => {
    client.readLessonVideo.mockResolvedValue({ ...publishedVideo, video: { ...publishedVideo.video, voice: false } });
    let finishVoice = (_result: unknown) => {};
    client.addLessonVideoStudioVoice.mockReturnValue(new Promise((resolve) => (finishVoice = resolve)));
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    const element = document.querySelector('cio-lesson-video-studio')!;

    element.dispatchEvent(new CustomEvent('cio-studio-action', { detail: { action: 'voice', voice: 'cloud' } }));

    await waitFor(() => expect(element.hasAttribute('voice-pending')).toBe(true));
    expect(element.getAttribute('voice')).toBe('browser');
    expect(client.addLessonVideoStudioVoice).toHaveBeenCalledWith('course-1', 'lesson-1', 'en', 'video-1');

    finishVoice({ ok: true, token: 'token-2' });
    await waitFor(() => expect(element.hasAttribute('voice-pending')).toBe(false));
    expect(element.getAttribute('voice')).toBe('cloud');
  });

  it("asks before it regenerates from the studio's menu", async () => {
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    expect(screen.queryByText('lesson_video.regenerate.confirm')).toBeNull();

    document
      .querySelector('cio-lesson-video-studio')!
      .dispatchEvent(new CustomEvent('cio-studio-action', { detail: { action: 'regenerate' } }));
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));

    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(1));
  });

  it('offers the way back and another try when the player cannot load', async () => {
    loader.loadLessonVideoPlayer.mockRejectedValueOnce(new Error('offline'));
    const { studio } = renderStudio();
    studio.openVideo('en');
    await screen.findByText('lesson_video.state.player_failed');
    expect(screen.getByLabelText('lesson_video.dig_deeper.back')).toBeTruthy();

    await fireEvent.click(screen.getByText('lesson_video.action.retry'));

    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
  });

  it("offers the way back itself while the studio's own row is not there", async () => {
    client.readLessonVideo.mockResolvedValue({ state: 'unavailable', error: 'down' });
    const { studio } = renderStudio();

    studio.openVideo('en');
    await screen.findByText('down');
    await fireEvent.click(screen.getByLabelText('lesson_video.dig_deeper.back'));

    expect(screen.queryByText('down')).toBeNull();
  });

  it("opens the dashboard's picker for the studio and hands back what was chosen", async () => {
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    const element = document.querySelector('cio-lesson-video-studio')!;
    expect(element.hasAttribute('image-picker')).toBe(true);

    const onPick = vi.fn();
    element.dispatchEvent(new CustomEvent('cio-studio-action', { detail: { action: 'pick-image', onPick } }));
    await waitFor(() => expect(picker).toHaveBeenCalledTimes(1));
    picker.mock.calls[0][1].onPick([{ url: 'https://media.example.com/a.jpg' }]);

    expect(onPick).toHaveBeenCalledWith({ url: 'https://media.example.com/a.jpg' });
    expect(picker.mock.calls[0][1].extraTab).toBeUndefined();
    expect(picker.mock.calls[0][1]).toMatchObject({
      title: 'lesson_video.free_pictures.title',
      hasLink: false,
      hasSteadyHeight: true
    });
  });

  it('adds the free picture search to the picker for a studio that hands it over, and shows a refusal', async () => {
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    const element = document.querySelector('cio-lesson-video-studio')!;
    expect(element.hasAttribute('image-picker-search')).toBe(true);

    const detail = {
      action: 'pick-image',
      picture: { name: 'Rain cloud', words: 'rain cloud', scene: 2 },
      searchPictures: vi.fn(),
      onPickFound: vi.fn(),
      onPick: vi.fn(async () => 'This picture is too small')
    };
    element.dispatchEvent(new CustomEvent('cio-studio-action', { detail }));
    await waitFor(() => expect(picker).toHaveBeenCalledTimes(1));
    expect(picker.mock.calls[0][1].extraTab.label).toBe('lesson_video.free_pictures.tab');
    picker.mock.calls[0][1].onPick([{ url: 'https://media.example.com/a.jpg' }]);

    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith('This picture is too small'));
  });

  const studioElement = () => document.querySelector('cio-lesson-video-studio');
  const act = (detail: object) => studioElement()!.dispatchEvent(new CustomEvent('cio-studio-action', { detail }));
  const videoNamed = (videoId: string, more: object = {}) => ({
    ...publishedVideo,
    video: { ...publishedVideo.video, videoId, playback: { token: `${videoId}-token` }, ...more }
  });

  it("opens the block's own video, and saves its edits there", async () => {
    client.readLessonVideo.mockResolvedValue(videoNamed('video-old'));
    client.fetchLessonVideoEditToken.mockResolvedValueOnce({ token: 'edit-old', expiresAt: null });
    const { studio } = renderStudio();
    studio.openVideo('en', 'video-old');

    await waitFor(() => expect(studioElement()?.getAttribute('edit-token')).toBe('edit-old'));
    expect(client.readLessonVideo).toHaveBeenCalledWith('course-1', 'lesson-1', 'en', 'video-old');
    expect(client.fetchLessonVideoEditToken).toHaveBeenCalledWith('course-1', 'lesson-1', 'en', 'video-old');
  });

  it('works on in the language of the video it was given', async () => {
    client.readLessonVideo.mockResolvedValue(videoNamed('video-es', { language: 'es' }));
    client.setLessonVideoPublished.mockResolvedValue({ ok: true, status: 'draft', token: 'new' });
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(studioElement()?.getAttribute('language')).toBe('es'));
    act({ action: 'unpublish' });

    expect(client.setLessonVideoPublished).toHaveBeenCalledWith('course-1', 'lesson-1', 'unpublish', 'es', 'video-es');
  });

  it.each([
    ['voice', { action: 'voice', voice: 'cloud' }, () => client.addLessonVideoStudioVoice, { ok: true, token: 'late' }],
    [
      'published state',
      { action: 'unpublish' },
      () => client.setLessonVideoPublished,
      { ok: true, status: 'draft', token: 'late' }
    ]
  ])('keeps a late %s off the video opened meanwhile', async (_what, detail, request, answer) => {
    let finish = (_result: unknown) => {};
    request().mockReturnValue(new Promise((resolve) => (finish = resolve)));
    client.readLessonVideo.mockResolvedValue(videoNamed('video-a', { voice: false }));
    const { studio, onVideoChange } = renderStudio();
    studio.openVideo('en', 'video-a');
    await waitFor(() => expect(studioElement()).not.toBeNull());
    act(detail);
    act({ action: 'close' });

    client.readLessonVideo.mockResolvedValue(videoNamed('video-b', { voice: false }));
    studio.openVideo('en', 'video-b');
    await waitFor(() => expect(studioElement()?.getAttribute('token')).toBe('video-b-token'));
    onVideoChange.mockClear();
    finish(answer);
    await waitFor(() => expect(onVideoChange).toHaveBeenCalled());

    expect(studioElement()?.getAttribute('token')).toBe('video-b-token');
    expect(studioElement()?.getAttribute('voice')).toBe('browser');
    expect(studioElement()?.getAttribute('status')).toBe('published');
    expect(studioElement()?.hasAttribute('voice-pending')).toBe(false);
  });

  it('shows the video that was made when the end of its stream is lost', async () => {
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'lost', code: 'LESSON_VIDEO_STREAM_ENDED' });
    const { studio, onVideoChange } = renderStudio();
    studio.askToRegenerate('en');
    client.readLessonVideo
      .mockResolvedValueOnce(videoNamed('video-1'))
      .mockResolvedValueOnce(videoNamed('video-1'))
      .mockResolvedValueOnce(videoNamed('video-2'));
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));

    await waitFor(() => expect(studioElement()?.getAttribute('token')).toBe('video-2-token'));
    await waitFor(() => expect(onVideoChange).toHaveBeenCalled());
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it('does not take a newer draft that was there already for the video of a lost stream', async () => {
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'lost', code: 'LESSON_VIDEO_STREAM_ENDED' });
    client.readLessonVideo.mockImplementation(async (...[, , , videoId]) => videoNamed(videoId ?? 'video-2'));
    const { studio } = renderStudio();
    studio.askToRegenerate('en', 'video-1');
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));

    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith('lost'));
  });

  it('makes nothing when it is closed before the video to replace is read', async () => {
    let answer = (_: unknown) => {};
    client.readLessonVideo.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { studio } = renderStudio();
    studio.askToRegenerate('en');
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));
    await fireEvent.keyDown(window, { key: 'Escape' });
    answer(videoNamed('video-1'));
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(client.generateLessonVideo).not.toHaveBeenCalled();
  });

  it('says so, and retries the same attempt, when a stream ends without a video', async () => {
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'lost', code: 'LESSON_VIDEO_STREAM_ENDED' });
    const { studio } = renderStudio();
    studio.askToRegenerate('en');
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith('lost'));
    await waitFor(() => expect(studioElement()).not.toBeNull());

    act({ action: 'regenerate' });
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));
    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(2));
    const [first, second] = client.generateLessonVideo.mock.calls.map(([, , options]) => options.regenerationKey);

    expect(second).toBe(first);
  });
});

describe('the monthly limit on new videos', () => {
  const studioElement = () => document.querySelector('cio-lesson-video-studio');
  const month = (used: number, limit: number | null) => ({
    used,
    limit,
    resetsAt: '2027-01-01T00:00:00.000Z',
    trial: null
  });
  const freeVideos = (used: number) => ({
    ...month(used, 2),
    trial: { maxTextLength: 3_000, isEmailVerified: true, hasTriesLeft: true }
  });
  const act = (action: string) =>
    studioElement()!.dispatchEvent(new CustomEvent('cio-studio-action', { detail: { action } }));
  const missing = (monthlyVideos?: object) => ({
    state: 'missing',
    playerOrigin: 'http://127.0.0.1:4100',
    monthlyVideos
  });
  const ready = (monthlyVideos?: object) => ({
    ...publishedVideo,
    video: { ...publishedVideo.video, monthlyVideos }
  });

  async function openStudio(read: object) {
    client.readLessonVideo.mockResolvedValue(read);
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(studioElement()).not.toBeNull());

    return studio;
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
    client.generateLessonVideo.mockResolvedValue({ ok: true });
  });

  it('puts nothing under a studio that has no place for the count', async () => {
    await openStudio(missing(month(12, 25)));

    expect(screen.queryByText('lesson_video.limit.count')).toBeNull();
    expect(studioElement()?.hasAttribute('usage-note')).toBe(false);
  });

  it.each([
    ['an API without the limit', undefined],
    ['an unlimited account', month(3, null)]
  ])('shows no count for %s, and generates', async (_case, monthlyVideos) => {
    await openStudio(missing(monthlyVideos));
    act('generate');

    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('lesson_video.limit.count')).toBeNull();
    expect(openLimitReachedPrompt).not.toHaveBeenCalled();
  });

  it('says the videos are used up instead of generating', async () => {
    await openStudio(missing(month(25, 25)));
    act('generate');

    await waitFor(() =>
      expect(openLimitReachedPrompt).toHaveBeenCalledWith('lessonVideos', {
        title: 'limit_reached.title.lessonVideos',
        body: 'lesson_video.limit.used_up_body'
      })
    );
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
  });

  it('offers the upgrade instead of an empty studio when the free videos are used up', async () => {
    client.readLessonVideo.mockResolvedValue(missing(freeVideos(2)));
    const { studio } = renderStudio();
    studio.openVideo('en');

    await waitFor(() =>
      expect(openLimitReachedPrompt).toHaveBeenCalledWith('lessonVideos', {
        title: 'lesson_video.trial.used_up_title',
        body: 'lesson_video.trial.used_up_body'
      })
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'lesson_video.studio.title' })).toBeNull());
  });

  it('offers the upgrade when a free video failed too often, with free videos left', async () => {
    const tried = freeVideos(1);
    client.readLessonVideo.mockResolvedValue(missing({ ...tried, trial: { ...tried.trial, hasTriesLeft: false } }));
    const { studio } = renderStudio();
    studio.openVideo('en');

    await waitFor(() =>
      expect(openLimitReachedPrompt).toHaveBeenCalledWith('lessonVideos', {
        title: 'lesson_video.trial.used_up_title',
        body: 'lesson_video.trial.tries_used_up_body'
      })
    );
  });

  it('opens and publishes a stored video when the free videos are used up, and refuses a new one', async () => {
    client.setLessonVideoPublished.mockResolvedValue({ ok: true, status: 'published', token: 'token-2' });
    await openStudio(ready(freeVideos(2)));
    expect(openLimitReachedPrompt).not.toHaveBeenCalled();

    act('publish');
    await waitFor(() => expect(client.setLessonVideoPublished).toHaveBeenCalled());

    act('regenerate');
    await waitFor(() => expect(openLimitReachedPrompt).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('lesson_video.regenerate.confirm')).toBeNull();
  });

  it('shows the stored video and the reason when a block asks for a new one at the limit', async () => {
    client.readLessonVideo.mockResolvedValue(ready(month(25, 25)));
    const { studio } = renderStudio();
    studio.askToRegenerate('en');
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));

    await waitFor(() => expect(studioElement()?.getAttribute('token')).toBe('token-1'));
    expect(openLimitReachedPrompt).toHaveBeenCalledTimes(1);
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
  });

  it('keeps the video on screen when another teacher took the last one meanwhile', async () => {
    await openStudio(ready(month(24, 25)));
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'used', code: 'LESSON_VIDEO_MONTHLY_LIMIT' });
    client.readLessonVideo.mockResolvedValue(ready(month(25, 25)));
    act('regenerate');
    expect(await screen.findByText('lesson_video.limit.count')).toBeTruthy();
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));

    await waitFor(() => expect(openLimitReachedPrompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(studioElement()?.getAttribute('token')).toBe('token-1'));
    expect(screen.queryByText('lesson_video.state.error')).toBeNull();
  });

  it('makes the video when a place came free since the studio read the count', async () => {
    await openStudio(missing(month(25, 25)));
    client.readLessonVideo.mockResolvedValue(missing(month(24, 25)));
    act('generate');

    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(1));
    expect(openLimitReachedPrompt).not.toHaveBeenCalled();
  });

  it('keeps an older video on screen when a new one is refused, without loading another', async () => {
    client.readLessonVideo.mockResolvedValue(ready(month(24, 25)));
    const { studio } = renderStudio();
    studio.openVideo('en', 'video-1');
    await waitFor(() => expect(studioElement()?.getAttribute('token')).toBe('token-1'));
    const shownElement = studioElement();
    const newest = ready(month(25, 25));
    client.readLessonVideo.mockResolvedValue({
      ...newest,
      video: { ...newest.video, videoId: 'video-2', playback: { token: 'token-2' } }
    });
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'used', code: 'LESSON_VIDEO_MONTHLY_LIMIT' });
    act('regenerate');
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));

    await waitFor(() => expect(openLimitReachedPrompt).toHaveBeenCalledTimes(1));
    expect(studioElement()).toBe(shownElement);
    expect(studioElement()?.getAttribute('token')).toBe('token-1');
  });

  it('keeps the chosen look when a first video is refused', async () => {
    await openStudio(missing(month(24, 25)));
    studioElement()!.dispatchEvent(
      new CustomEvent('cio-studio-action', { detail: { action: 'look', theme: 'paper.garden' } })
    );
    client.readLessonVideo.mockResolvedValue(missing(month(25, 25)));
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'used', code: 'LESSON_VIDEO_MONTHLY_LIMIT' });
    act('generate');

    await waitFor(() => expect(openLimitReachedPrompt).toHaveBeenCalledTimes(1));
    expect(studioElement()?.getAttribute('theme')).toBe('paper.garden');
  });

  it('says why nothing was made when the place came free right after the refusal', async () => {
    await openStudio(missing(month(24, 25)));
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'used', code: 'LESSON_VIDEO_MONTHLY_LIMIT' });
    act('generate');

    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith('used'));
    expect(openLimitReachedPrompt).not.toHaveBeenCalled();
  });
});

describe('a video that is already being made', () => {
  const studioElement = () => document.querySelector('cio-lesson-video-studio');
  const act = (action: string) =>
    studioElement()!.dispatchEvent(new CustomEvent('cio-studio-action', { detail: { action } }));
  const beingMade = 'lesson_video.state.being_made';
  const missing = (languagesBeingMade: string[] = []) => ({
    state: 'missing',
    playerOrigin: 'http://127.0.0.1:4100',
    languagesBeingMade
  });
  const ready = (videoId: string, languagesBeingMade: string[] = []) => ({
    ...publishedVideo,
    video: { ...publishedVideo.video, videoId, playback: { token: `${videoId}-token` }, languagesBeingMade }
  });

  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('says so instead of offering to generate, and opens by itself when it is ready', async () => {
    client.readLessonVideo.mockResolvedValue(missing(['en']));
    const { studio, onVideoChange } = renderStudio();
    studio.openVideo('en');

    expect(await screen.findByText(beingMade)).toBeTruthy();
    expect(studioElement()).toBeNull();

    client.readLessonVideo.mockResolvedValue(ready('video-new'));
    await vi.advanceTimersByTimeAsync(5_000);

    await waitFor(() => expect(studioElement()?.getAttribute('token')).toBe('video-new-token'));
    expect(screen.queryByText(beingMade)).toBeNull();
    expect(onVideoChange).toHaveBeenCalled();
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it('notices one that was registered just after the studio opened', async () => {
    client.readLessonVideo.mockResolvedValue(missing());
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(studioElement()).not.toBeNull());

    client.readLessonVideo.mockResolvedValue(missing(['en']));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await screen.findByText(beingMade)).toBeTruthy();

    client.readLessonVideo.mockResolvedValue(ready('video-new'));
    await vi.advanceTimersByTimeAsync(5_000);
    await waitFor(() => expect(studioElement()?.getAttribute('token')).toBe('video-new-token'));
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it('waits also when the service cannot return the old video', async () => {
    client.readLessonVideo.mockResolvedValue({
      state: 'unavailable',
      error: 'down',
      videoId: 'video-1',
      languagesBeingMade: ['en']
    });
    const { studio } = renderStudio();
    studio.openVideo('en');

    expect(await screen.findByText(beingMade)).toBeTruthy();
  });

  it('opens the new video, not the one its block named, after a regeneration', async () => {
    client.readLessonVideo.mockImplementation(async (...[, , , videoId]) => ready(videoId ?? 'video-1', ['en']));
    const { studio } = renderStudio();
    studio.openVideo('en', 'video-1');
    await screen.findByText(beingMade);

    client.readLessonVideo.mockImplementation(async (...[, , , videoId]) => ready(videoId ?? 'video-2'));
    await vi.advanceTimersByTimeAsync(5_000);

    await waitFor(() => expect(studioElement()?.getAttribute('token')).toBe('video-2-token'));
  });

  it('says it failed, and lets the teacher try again at once', async () => {
    client.readLessonVideo.mockResolvedValue(missing(['en']));
    const { studio } = renderStudio();
    studio.openVideo('en');
    await screen.findByText(beingMade);

    client.readLessonVideo.mockResolvedValue(missing());
    client.generateLessonVideo.mockResolvedValue({ ok: true });
    await vi.advanceTimersByTimeAsync(5_000);
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith('lesson_video.state.error'));
    await waitFor(() => expect(studioElement()).not.toBeNull());

    act('generate');
    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(1));
  });

  it('waits for the video when the server refuses a second one', async () => {
    client.readLessonVideo.mockResolvedValue(missing());
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(studioElement()).not.toBeNull());

    client.readLessonVideo.mockResolvedValue(missing(['en']));
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'busy', code: 'LESSON_VIDEO_IN_PROGRESS' });
    act('generate');

    expect(await screen.findByText(beingMade)).toBeTruthy();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it('keeps waiting without an error when its own stream breaks off', async () => {
    client.readLessonVideo.mockResolvedValue(missing());
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(studioElement()).not.toBeNull());

    client.readLessonVideo.mockResolvedValue(missing(['en']));
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'lost', code: 'LESSON_VIDEO_STREAM_ENDED' });
    act('generate');

    expect(await screen.findByText(beingMade)).toBeTruthy();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it('stops asking once the studio is closed', async () => {
    client.readLessonVideo.mockResolvedValue(missing(['en']));
    const { studio } = renderStudio();
    studio.openVideo('en');
    await screen.findByText(beingMade);
    await fireEvent.keyDown(window, { key: 'Escape' });
    const reads = client.readLessonVideo.mock.calls.length;
    await vi.advanceTimersByTimeAsync(20_000);

    expect(client.readLessonVideo).toHaveBeenCalledTimes(reads);
  });

  it('holds up nothing in another language', async () => {
    client.readLessonVideo.mockResolvedValue(missing(['da']));
    const { studio } = renderStudio();
    studio.openVideo('en');

    await waitFor(() => expect(studioElement()).not.toBeNull());
    expect(screen.queryByText(beingMade)).toBeNull();
  });
});

describe('a studio that tells by itself how a first video is coming along', () => {
  const studioElement = () => document.querySelector('cio-lesson-video-studio');
  const attribute = (name: string) => studioElement()!.getAttribute(name);
  const ingest = vi.fn();
  const act = (action: string) =>
    studioElement()!.dispatchEvent(new CustomEvent('cio-studio-action', { detail: { action } }));
  const resetsAt = '2027-01-01T00:00:00.000Z';
  const month = (used: number, limit: number | null) => ({ used, limit, resetsAt, trial: null });
  const freeVideos = (used: number, isEmailVerified = true) => ({
    used,
    limit: 2,
    resetsAt,
    trial: { maxTextLength: 3_000, isEmailVerified, hasTriesLeft: true }
  });
  const withoutCredits = { ...freeVideos(0), hasCredits: false };
  const missing = (rest: object = {}) => ({
    state: 'missing',
    playerOrigin: 'http://127.0.0.1:4100',
    monthlyVideos: month(300, null),
    textLength: 500,
    ...rest
  });

  async function openStudio(read: object) {
    client.readLessonVideo.mockResolvedValue(read);
    const { studio } = renderStudio();
    studio.openVideo('en');
    await waitFor(() => expect(studioElement()).not.toBeNull());
    (studioElement() as unknown as { ingest: typeof ingest }).ingest = ingest;

    return studio;
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
    loader.studioShowsMaking.mockReturnValue(true);
  });

  it('is told nothing it has to say on an account without a number', async () => {
    await openStudio(missing());

    for (const name of ['making', 'cannot-make', 'usage-note']) expect(studioElement()!.hasAttribute(name)).toBe(false);
  });

  it.each([
    ['the count of a month', month(3, 25), 'lesson_video.limit.count'],
    ['all free videos', freeVideos(0), 'lesson_video.trial.all_left'],
    ['the last free video', freeVideos(1), 'lesson_video.trial.one_left']
  ])('shows %s', async (_case, monthlyVideos, note) => {
    await openStudio(missing({ monthlyVideos }));

    expect(attribute('usage-note')).toBe(note);
    expect(studioElement()!.hasAttribute('cannot-make')).toBe(false);
  });

  it.each([
    ['used-up videos', { monthlyVideos: month(25, 25) }, 'lesson_video.limit.used_up_body'],
    ['free videos without credits', { monthlyVideos: withoutCredits }, 'lesson_video.credits.used_up'],
    ['an address that is not verified', { monthlyVideos: freeVideos(0, false) }, 'lesson_video.trial.verify_email'],
    ['a lesson without text', { textLength: 0 }, 'lesson_video.state.no_text'],
    [
      'a text too long for a free video',
      { monthlyVideos: freeVideos(0), textLength: 3_001 },
      'lesson_video.trial.too_long'
    ]
  ])('says why there can be no video for %s, and asks for none', async (_case, read, reason) => {
    await openStudio(missing(read));
    expect(attribute('cannot-make')).toBe(reason);

    act('generate');
    await waitFor(() => expect(client.readLessonVideo).toHaveBeenCalledTimes(2));
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
  });

  it('shows no count of free videos without credits, and the way to more when asked for one', async () => {
    await openStudio(missing({ monthlyVideos: withoutCredits }));
    expect(studioElement()!.hasAttribute('usage-note')).toBe(false);

    act('generate');
    await waitFor(() => expect(openLimitReachedPrompt).toHaveBeenCalledWith('aiTokens'));
  });

  it('makes a video from a text of any length on a plan with Video Maker', async () => {
    client.generateLessonVideo.mockResolvedValue({ ok: true });
    await openStudio(missing({ textLength: 9_000 }));
    act('generate');

    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalled());
  });

  it('stays in sight while the video is made, until its first line', async () => {
    let finish = (_result: object) => {};
    client.generateLessonVideo.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await openStudio(missing());
    act('generate');

    await waitFor(() => expect(attribute('making')).toBe(''));
    expect(screen.queryByText('lesson_video.state.generating')).toBeNull();

    const { onEvent } = client.generateLessonVideo.mock.calls[0][2];
    onEvent({ event: 'op', data: { seq: 1 } });
    await waitFor(() => expect(studioElement()!.hasAttribute('making')).toBe(false));
    expect(ingest).toHaveBeenCalledWith({ event: 'op', data: { seq: 1 } });
    finish({ ok: true });
  });

  it('gives the reason of a failure and can be asked again', async () => {
    client.generateLessonVideo.mockResolvedValue({
      ok: false,
      error: 'service down',
      code: 'LESSON_VIDEO_SERVICE_ERROR'
    });
    await openStudio(missing());
    const shown = studioElement();
    act('generate');

    await waitFor(() => expect(ingest).toHaveBeenCalledWith({ event: 'error', data: { message: 'service down' } }));
    await waitFor(() => expect(studioElement()!.hasAttribute('making')).toBe(false));
    expect(studioElement()).toBe(shown);
    expect(screen.queryByText('lesson_video.action.retry')).toBeNull();

    act('generate');
    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(2));
  });

  describe('after a video that stopped halfway', () => {
    const failed = { ok: false, error: 'service down', code: 'LESSON_VIDEO_GENERATION_FAILED' };
    const told = { event: 'error', data: { message: 'lesson_video.state.error' } };

    async function breakOff() {
      client.generateLessonVideo.mockImplementationOnce(async (_courseId, _lessonId, { onEvent }) => {
        (studioElement() as unknown as { ingest: typeof ingest }).ingest = ingest;
        onEvent({ event: 'op', data: { seq: 1 } });

        return failed;
      });
    }

    it('keeps the first scenes on screen, says so in plain words and makes the video again', async () => {
      await breakOff();
      client.generateLessonVideo.mockResolvedValue({ ok: true });
      await openStudio(missing());
      const shown = studioElement();
      act('generate');

      await waitFor(() => expect(ingest).toHaveBeenLastCalledWith(told));
      expect(studioElement()).toBe(shown);
      expect(screen.queryByText('lesson_video.action.retry')).toBeNull();

      act('generate');
      await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(2));
      expect(studioElement()).not.toBe(shown);
      expect(client.generateLessonVideo.mock.calls[1][2].force).toBe(false);
    });

    it('repeats a regeneration under the same key', async () => {
      const ready = { ...publishedVideo, video: { ...publishedVideo.video, monthlyVideos: month(300, null) } };
      const studio = await openStudio(ready);
      act('close');
      await waitFor(() => expect(studioElement()).toBeNull());
      await breakOff();
      client.generateLessonVideo.mockResolvedValue({ ok: true });
      studio.askToRegenerate('en');
      await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));
      await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(ingest).toHaveBeenLastCalledWith(told));

      act('generate');
      await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(2));
      const [first, second] = client.generateLessonVideo.mock.calls.map(([, , options]) => options);
      expect(second.force).toBe(true);
      expect(second.regenerationKey).toBe(first.regenerationKey);
    });
  });

  it('stays open without credits, with the way to more', async () => {
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'no credits', code: 'TOKEN_LIMIT_REACHED' });
    const studio = await openStudio(missing());
    act('generate');

    await waitFor(() => expect(openLimitReachedPrompt).toHaveBeenCalledWith('aiTokens'));
    await waitFor(() => expect(attribute('cannot-make')).toBe('no credits'));

    act('close');
    await waitFor(() => expect(studioElement()).toBeNull());
    studio.openVideo('en');
    await waitFor(() => expect(studioElement()?.hasAttribute('cannot-make')).toBe(false));
  });

  it('says that the credits left are too few for this video, with the way to more', async () => {
    client.generateLessonVideo.mockResolvedValue({ ok: false, error: 'no credits', code: 'TOKEN_LIMIT_REACHED' });
    await openStudio(missing({ monthlyVideos: { ...month(300, null), hasCredits: true } }));
    act('generate');

    await waitFor(() => expect(attribute('cannot-make')).toBe('lesson_video.credits.too_few'));
    expect(openLimitReachedPrompt).toHaveBeenCalledWith('aiTokens', {
      title: 'lesson_video.credits.too_few',
      body: 'lesson_video.credits.too_few_body'
    });
  });

  it('shows a video that someone else has made, and plays it when it is ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    try {
      await openStudio(missing({ languagesBeingMade: ['en'] }));
      expect(attribute('making')).toBe('');
      expect(attribute('usage-note')).toBe('lesson_video.state.being_made');
      expect(studioElement()!.hasAttribute('cannot-make')).toBe(false);

      client.readLessonVideo.mockResolvedValue(publishedVideo);
      await vi.advanceTimersByTimeAsync(5_000);

      await waitFor(() => expect(attribute('token')).toBe('token-1'));
      for (const name of ['making', 'usage-note']) expect(studioElement()!.hasAttribute(name)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

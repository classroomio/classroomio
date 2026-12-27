// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte/svelte5';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({
  readLessonVideo: vi.fn(),
  generateLessonVideo: vi.fn(),
  fetchLessonVideoEditToken: vi.fn(async () => null),
  addLessonVideoStudioVoice: vi.fn(),
  attachLessonVideoToLesson: vi.fn(),
  saveLessonVideoSettings: vi.fn(),
  setLessonVideoPublished: vi.fn()
}));

const passthrough = vi.hoisted(
  () => (anchor: unknown, props: { children?: (anchor: unknown) => void }) => props.children?.(anchor)
);

const picker = vi.hoisted(() => vi.fn());

vi.mock('@cio/ui/base/dialog', () => ({
  Root: passthrough,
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
const loader = vi.hoisted(() => ({ loadLessonVideoPlayer: vi.fn(), studioShowsHostSettings: vi.fn() }));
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
    client.readLessonVideo.mockResolvedValue(publishedVideo);
    client.generateLessonVideo.mockResolvedValue({ ok: true });
  });

  it("opens on the block's language without making a video", async () => {
    const { studio } = renderStudio();

    studio.openVideo('es');

    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    expect(client.readLessonVideo).toHaveBeenCalledWith('course-1', 'lesson-1', 'es');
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
  });
});

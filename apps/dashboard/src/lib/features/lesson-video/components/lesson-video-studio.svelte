<script lang="ts">
  import { onMount, tick } from 'svelte';
  import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Spinner } from '@cio/ui/base/spinner';
  import { Switch } from '@cio/ui/base/switch';
  import { snackbar, snackbarMovesToBottom } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import ImagePicker from '$features/block/components/image/image-picker.svelte';
  import type { ImagePickerProps } from '$features/block/utils/types';

  import {
    addLessonVideoStudioVoice,
    addLessonVideoToLibrary,
    attachLessonVideoToLesson,
    fetchLessonVideoEditToken,
    generateLessonVideo,
    LESSON_VIDEO_STREAM_ENDED,
    readLessonVideo,
    saveLessonVideoSettings,
    setLessonVideoPublished,
    type LessonVideoRead,
    type LessonVideoStatus
  } from '../utils/client';
  import { checkAgainForGeneration, languagesBeingMade, waitForLessonVideo } from '../utils/being-made';
  import { watchRequestsInFlight } from '../utils/in-flight';
  import { LESSON_VIDEO_DEFAULT_LANGUAGE, lessonVideoInLesson } from '../utils/in-lesson';
  import {
    showCreditsRefusal,
    showLessonVideoLimit,
    showOutOfCredits,
    videosLeftText,
    whyNoNewVideo
  } from '../utils/monthly-limit';
  import FreePictures from './free-pictures.svelte';
  import { toLessonVideoImage } from '../utils/picked-image';
  import { loadLessonVideoPlayer, studioShowsHostSettings, studioShowsMaking } from '../utils/player-loader';
  import {
    LESSON_VIDEO_STUDIO_ELEMENT_TAG,
    type LessonVideoElement,
    type LessonVideoMonth,
    type LessonVideoPictureRequest,
    type LessonVideoShown,
    type LessonVideoStudioActionDetail
  } from '../utils/types';

  interface Props {
    /** Null for a media library video, whose entry `lessonId` then names. */
    courseId: string | null;
    lessonId: string;
    lessonTitle?: string;
    language?: string;
    open?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
    /** Called whenever what the lesson shows for this video may be out of date. `shown` names the one video that changed. */
    onVideoChange?: (shown?: LessonVideoShown) => void;
    /** The languages the lesson holds a video block for, as the lesson page shows them. */
    videoBlockLanguages?: string[];
  }

  let {
    courseId,
    lessonId,
    lessonTitle = '',
    language: initialLanguage = LESSON_VIDEO_DEFAULT_LANGUAGE,
    open = $bindable(false),
    onOpenChange,
    onVideoChange,
    videoBlockLanguages
  }: Props = $props();

  type State = 'loading' | 'missing' | 'ready' | 'being-made' | 'unconfigured' | 'unavailable';
  /** The server's reasons that a teacher can only clear outside the studio. */
  const REFUSALS_OF_REQUEST = ['VALIDATION_ERROR', 'LESSON_VIDEO_TEXT_TOO_LONG', 'EMAIL_NOT_VERIFIED'];

  type LessonVideoAdopted = { videoId: string; token: string; status: LessonVideoStatus; theme?: string };

  let loadState = $state<State>('loading');
  let playerOrigin = $state('');
  let error = $state('');
  let generating = $state(false);
  let playerFailed = $state(false);
  let studioHasSettings = $state(false);
  /** The studio itself says that a first video is being made, or why it cannot be, so nothing covers it. */
  let studioTellsMaking = $state(false);
  /** True once the element has an event to draw, so the cover lifts as it starts rather than at `done`. */
  let stageStarted = $state(false);
  let status = $state<LessonVideoStatus | null>(null);
  let language = $state(initialLanguage);
  /** The name of the look, as the studio gave it. Undefined until someone chose one or a video has one. */
  let theme = $state<string>();
  let voice = $state(true);
  let videoExists = $state(false);
  /** The video on screen, so a request names it instead of a newer one made meanwhile. */
  let videoId = $state<string>();
  /** The video that is getting its studio voice, which can be another one than the video on screen. */
  let voicingVideoId = $state<string>();
  let readInLesson = $state(false);
  let hasOwnText = $state(false);
  let regenerateOpen = $state(false);
  let regenerationKey = $state<string | null>(null);
  /** The account's videos of this month. Undefined until the first read, and from an API that has no limit yet. */
  let monthlyVideos = $state<LessonVideoMonth>();
  /** Characters of the text a video is made from. Undefined until the first read, and from an API that does not say. */
  let textLength = $state<number>();
  /** Why the server refused the last request for a first video. */
  let refusal = $state<string>();
  let onImagePicked = $state.raw<LessonVideoStudioActionDetail['onPick'] | null>(null);
  let pictureRequest = $state.raw<LessonVideoPictureRequest | null>(null);

  let container = $state<HTMLDivElement | null>(null);
  let studio = $state<LessonVideoElement | null>(null);
  let generation: AbortController | null = null;
  /** Set when the last video stopped after its first scenes: whether it was a regeneration, so trying again repeats that. */
  let brokenOff: { force: boolean } | null = null;
  let editTokenTimer: ReturnType<typeof setTimeout> | null = null;
  /** The video a block asked for. Without one the lesson's newest is shown. */
  let requestedVideoId: string | undefined;
  let regenerateOnLoad = false;
  /** Counts loads, so an answer for a language the teacher has left is dropped. */
  let latestLoad = 0;
  let stopWatchingRequests: (() => void) | null = null;

  const addingVoice = $derived(voicingVideoId !== undefined && voicingVideoId === videoId);
  const videosLeft = $derived(videosLeftText(monthlyVideos));
  const tellsMaking = $derived(Boolean(studio) && studioTellsMaking);
  const makingFirst = $derived(generating && !videoExists && !stageStarted);
  const showStudio = $derived(
    loadState === 'ready' || loadState === 'missing' || generating || (loadState === 'being-made' && tellsMaking)
  );
  const cannotMake = $derived(refusal ?? whyNoNewVideo(monthlyVideos, textLength));

  /** A library video that was copied from a lesson can only be made again there. */
  const canRegenerate = $derived(courseId !== null || hasOwnText);

  const stageCovered = $derived(
    loadState === 'loading' || ((loadState === 'being-made' || makingFirst) && !tellsMaking)
  );
  /** The studio element brings the one row of controls; until it is on screen a plain row holds its place. */
  const studioRowVisible = $derived(Boolean(studio) && showStudio && !stageCovered && !playerFailed);

  /**
   * What the lesson holds right now. The page passes its block list, unsaved edits included, so a
   * block the teacher just removed stops counting before the server agrees; without a list the
   * video read's own answer is all there is.
   */
  const inLesson = $derived(
    lessonVideoInLesson({ blockLanguages: videoBlockLanguages, language, videoExists, readInLesson })
  );

  /** Opens the studio on one video, or on the lesson's newest in a language when `shownVideoId` is left out. */
  export function openVideo(videoLanguage: string, shownVideoId?: string) {
    language = videoLanguage;
    requestedVideoId = shownVideoId;
    handleOpenChange(true);
  }

  /** Asks before making a new video in the language and look of one. The studio opens once the teacher confirms. */
  export function askToRegenerate(videoLanguage: string, shownVideoId?: string) {
    language = videoLanguage;
    requestedVideoId = shownVideoId;
    void openRegenerate();
  }

  /** Reads again before it refuses, because a place may have come free or the text changed since the studio read it. */
  async function isRefused(): Promise<boolean> {
    if (!whyNoNewVideo(monthlyVideos, textLength)) return false;

    await refreshMonthlyVideos();
    if (showLessonVideoLimit(monthlyVideos) || showOutOfCredits(monthlyVideos)) return true;

    const reason = whyNoNewVideo(monthlyVideos, textLength);
    if (reason) snackbar.error(reason);

    return reason !== undefined;
  }

  async function openRegenerate() {
    if (await isRefused()) return;

    regenerateOpen = true;
  }

  function keepMonthlyVideos(result: LessonVideoRead) {
    if (result.state !== 'missing' && result.state !== 'ready') return;

    const read = result.state === 'ready' ? result.video : result;
    monthlyVideos = read.monthlyVideos;
    textLength = read.textLength;
  }

  async function refreshMonthlyVideos() {
    keepMonthlyVideos(await readLessonVideo(courseId, lessonId, language));
  }

  /** Shows the lesson's video in one language to students, or hides it from them again. */
  export function changePublished(videoLanguage: string, action: 'approve' | 'unpublish', shownVideoId?: string) {
    language = videoLanguage;

    return setPublished(action, shownVideoId);
  }

  /**
   * Drops everything the previous video contributed. A lesson without a video in this language has
   * nothing for the element to show, so it is unmounted rather than handed a token that does not
   * exist, and the bar must not keep the last video's status or in-lesson state.
   */
  function clearVideo() {
    videoExists = false;
    videoId = undefined;
    stageStarted = false;
    readInLesson = false;
    status = null;
    resetStudio();
  }

  /** The element rebuilds on any attribute write, so only a real change is sent to it. */
  function setAttributeValue(element: LessonVideoElement, name: string, value: string | null) {
    if (value === null) {
      if (element.hasAttribute(name)) element.removeAttribute(name);

      return;
    }

    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }

  async function mountStudio(playbackToken?: string) {
    if (!container || !playerOrigin) return;

    playerFailed = false;

    try {
      await loadLessonVideoPlayer(playerOrigin);
      studioHasSettings = studioShowsHostSettings();
      studioTellsMaking = studioShowsMaking();

      const element = document.createElement(LESSON_VIDEO_STUDIO_ELEMENT_TAG) as LessonVideoElement;
      element.className = 'block h-full w-full';
      setAttributeValue(element, 'look-menu', '');
      setAttributeValue(element, 'theme', theme ?? null);
      setAttributeValue(element, 'voice', voice ? 'cloud' : 'browser');
      setAttributeValue(element, 'language', language);
      setAttributeValue(element, 'image-picker', '');
      setAttributeValue(element, 'image-picker-search', '');
      setAttributeValue(element, 'host-settings', '');
      applyLesson(element);
      setAttributeValue(element, 'status', status);
      setAttributeValue(element, 'token', playbackToken ?? null);
      element.addEventListener('cio-studio-action', handleStudioAction);

      container.replaceChildren(element);
      studio = element;

      await refreshEditToken();
    } catch {
      playerFailed = true;
    }
  }

  /**
   * Hands the studio the token its narration edits and assistant changes are saved with, and asks
   * for a new one a minute before it expires so a long session never starts failing to save.
   */
  async function refreshEditToken() {
    if (!videoExists) return;

    const shownVideoId = videoId;
    const editToken = await fetchLessonVideoEditToken(courseId, lessonId, language, shownVideoId);

    if (!editToken || !studio || videoId !== shownVideoId) return;

    setAttributeValue(studio, 'edit-token', editToken.token);

    if (editTokenTimer) clearTimeout(editTokenTimer);

    if (!editToken.expiresAt) return;

    const refreshInMs = new Date(editToken.expiresAt).getTime() - Date.now() - 60_000;

    if (refreshInMs <= 0) return;

    editTokenTimer = setTimeout(() => void refreshEditToken(), refreshInMs);
  }

  function clearEditToken() {
    if (editTokenTimer) clearTimeout(editTokenTimer);

    editTokenTimer = null;

    if (studio) setAttributeValue(studio, 'edit-token', null);
  }

  function applyLesson(element: LessonVideoElement) {
    setAttributeValue(element, 'lesson-title', lessonTitle || null);
    setAttributeValue(element, 'in-lesson', inLesson ? '' : null);
    setAttributeValue(element, 'in-library', courseId ? null : '');
    setAttributeValue(element, 'can-add-to-library', courseId ? '' : null);
    setAttributeValue(element, 'no-regenerate', canRegenerate ? null : '');
    setAttributeValue(element, 'voice-pending', addingVoice ? '' : null);

    if (!studioTellsMaking) return;

    const isBeingMade = loadState === 'being-made';
    setAttributeValue(element, 'making', makingFirst || isBeingMade ? '' : null);
    setAttributeValue(element, 'cannot-make', isBeingMade ? null : (cannotMake ?? null));
    setAttributeValue(element, 'usage-note', isBeingMade ? $t('lesson_video.state.being_made') : (videosLeft ?? null));
  }

  function handleStudioAction(event: Event) {
    const {
      action,
      theme: look,
      voice: chosenVoice,
      onPick,
      picture,
      searchPictures,
      onPickFound
    } = (event as CustomEvent<LessonVideoStudioActionDetail | null>).detail ?? {};

    if (action === 'generate') void (brokenOff ? makeAgain(brokenOff.force) : generateFirst());
    if (action === 'publish') void setPublished('approve', videoId);
    if (action === 'unpublish') void setPublished('unpublish', videoId);
    if (action === 'save') void saveToLesson();
    if (action === 'add-to-library') void addToLibrary();
    if (action === 'look' && look) void changeTheme(look);
    if (action === 'voice' && chosenVoice) void changeVoice(chosenVoice === 'cloud');
    if (action === 'regenerate') void openRegenerate();
    if (action === 'close') handleOpenChange(false);
    if (action === 'pick-image') {
      onImagePicked = onPick ?? null;
      pictureRequest = picture && searchPictures && onPickFound ? { picture, searchPictures, onPickFound } : null;
    }
  }

  const handleImagePicked: ImagePickerProps['onPick'] = async ([image], photo) => {
    const usePicture = onImagePicked;
    onImagePicked = null;
    if (!image) return;

    try {
      const pictureRefusal = await usePicture?.(toLessonVideoImage(image.url, photo));
      if (pictureRefusal) snackbar.error(pictureRefusal);
    } catch (error) {
      console.error('lesson-video: the picture could not be replaced', error);
      snackbar.error('lesson_video.state.unavailable');
    }
  };

  function closePickerOf(request: LessonVideoPictureRequest) {
    if (request === pictureRequest) onImagePicked = null;
  }

  async function load() {
    const shouldRegenerate = regenerateOnLoad;
    regenerateOnLoad = false;
    loadState = 'loading';
    error = '';
    refusal = undefined;

    const readingLanguage = language;
    latestLoad += 1;
    const thisLoad = latestLoad;
    const result = await readLessonVideo(courseId, lessonId, readingLanguage, requestedVideoId);
    if (thisLoad !== latestLoad) return;

    keepMonthlyVideos(result);

    if (result.state === 'unconfigured') {
      loadState = 'unconfigured';
      return;
    }

    const shownLanguage = result.state === 'ready' ? result.video.language : readingLanguage;
    const languageBeingMade = languagesBeingMade(result).find(
      (making) => making === readingLanguage || making === shownLanguage
    );

    if (languageBeingMade) {
      void waitUntilMade(languageBeingMade, thisLoad, requestedVideoId ? undefined : result);
      return;
    }

    if (result.state === 'missing') {
      if (monthlyVideos?.trial && showLessonVideoLimit(monthlyVideos)) {
        handleOpenChange(false);
        return;
      }

      playerOrigin = result.playerOrigin;
      theme = undefined;
      clearVideo();
      hasOwnText = true;
      loadState = 'missing';
      void followLateGeneration(result, thisLoad);

      await tick();
      if (!studio) await mountStudio();
      return;
    }

    if (result.state === 'unavailable') {
      clearVideo();
      error = result.error;
      loadState = 'unavailable';
      return;
    }

    playerOrigin = result.video.playerOrigin;
    language = result.video.language;
    theme = result.video.theme;
    voice = result.video.voice ?? true;

    if (shouldRegenerate && !showLessonVideoLimit(monthlyVideos)) {
      clearVideo();
      await generate(true);
      return;
    }

    status = result.video.status;
    videoExists = true;
    videoId = result.video.videoId;
    readInLesson = result.video.inLesson;
    hasOwnText = result.video.hasOwnText ?? false;
    loadState = 'ready';

    await tick();

    if (!studio) await mountStudio(result.video.playback.token);
    else setAttributeValue(studio, 'token', result.video.playback.token);
  }

  /** Asks once more whether a first video is being made, for a studio that was opened just before that was registered. */
  async function followLateGeneration(firstRead: LessonVideoRead, thisLoad: number) {
    const readingLanguage = language;
    const isStopped = () => thisLoad !== latestLoad || generating || loadState !== 'missing';
    const read = await checkAgainForGeneration({
      courseId,
      lessonId,
      language: readingLanguage,
      firstRead,
      isStopped
    });

    if (read && languagesBeingMade(read).includes(readingLanguage)) {
      await waitUntilMade(readingLanguage, thisLoad, read);
    }
  }

  /** Covers the stage while this teacher's earlier request or a colleague's makes the video, then opens what came of it. */
  async function waitUntilMade(languageBeingMade: string, thisLoad: number, firstRead?: LessonVideoRead) {
    language = languageBeingMade;
    regenerationKey = null;
    clearVideo();
    loadState = 'being-made';
    if (firstRead) void showBeingMade(firstRead);

    const isStopped = () => thisLoad !== latestLoad;
    const ended = await waitForLessonVideo({
      courseId,
      lessonId,
      language: languageBeingMade,
      firstRead,
      isStopped
    });
    if (!ended) return;

    if (ended.isMade) requestedVideoId = undefined;
    await load();

    if (ended.isMade) onVideoChange?.();
    else snackbar.error(t.get('lesson_video.state.error'));
  }

  /** Puts the studio itself on screen for the wait, when it can say that the video is being made. */
  async function showBeingMade(read: LessonVideoRead) {
    if (read.state === 'missing') playerOrigin = read.playerOrigin;
    if (read.state === 'ready') playerOrigin = read.video.playerOrigin;

    await tick();
    if (loadState === 'being-made' && !studio) await mountStudio();
  }

  /** The token and status a finished generation leaves behind, or null when the frame is unusable. */
  function readDoneFrame(data: Record<string, unknown>): LessonVideoAdopted | null {
    const playback = data.playback as { token?: unknown; theme?: unknown } | null | undefined;
    const token = typeof playback?.token === 'string' ? playback.token : '';
    const nextStatus = data.status;
    const nextVideoId = typeof data.videoId === 'string' ? data.videoId : '';

    if (!token || !nextVideoId || (nextStatus !== 'draft' && nextStatus !== 'published')) return null;

    const look = typeof playback?.theme === 'string' ? playback.theme : undefined;

    return { videoId: nextVideoId, token, status: nextStatus, theme: look };
  }

  /**
   * Adopts a video the element has already drawn: the token lets it resume the same video later,
   * and nothing here remounts the element or resets what the teacher is watching.
   */
  function adoptGeneratedVideo(adopted: LessonVideoAdopted) {
    videoExists = true;
    videoId = adopted.videoId;
    status = adopted.status;
    theme = adopted.theme ?? theme;
    loadState = 'ready';

    if (studio) {
      setAttributeValue(studio, 'theme', theme ?? null);
      setAttributeValue(studio, 'token', adopted.token);
      setAttributeValue(studio, 'status', status);
    }

    void refreshEditToken();
  }

  async function generateFirst() {
    refusal = undefined;
    if (await isRefused()) return;
    if (open) await generate();
  }

  /** Starts over after a video that stopped halfway, with nothing of it left on screen. */
  async function makeAgain(force: boolean) {
    if (await isRefused()) return;
    if (!open) return;

    clearVideo();
    await generate(force);
  }

  async function generate(force = false) {
    if (force && !regenerationKey) regenerationKey = crypto.randomUUID();
    brokenOff = null;

    generation?.abort();
    const thisGeneration = new AbortController();
    generation = thisGeneration;
    const videoBefore = videoId ?? requestedVideoId;
    requestedVideoId = undefined;
    generating = true;
    stageStarted = false;
    error = '';

    const newestBefore = force ? await readNewestVideoId() : undefined;
    if (generation !== thisGeneration) return;

    await tick();
    if (!studio) await mountStudio();

    let adopted: LessonVideoAdopted | null = null;

    const result = await generateLessonVideo(courseId, lessonId, {
      theme,
      voice,
      language,
      force,
      regenerationKey: force ? (regenerationKey ?? undefined) : undefined,
      signal: thisGeneration.signal,
      onEvent: (event) => {
        if (generation !== thisGeneration) return;

        studio?.ingest?.({ event: event.event, data: event.data });

        if (event.event === 'op' || event.event === 'clip') stageStarted = true;
        if (event.event === 'done') adopted = readDoneFrame(event.data);
      }
    });

    if (generation !== thisGeneration) return;

    generating = false;

    if (!result.ok) {
      const canTellRefusal = loadState === 'missing' && !force && !stageStarted && tellsMaking;

      if (result.code === 'TOKEN_LIMIT_REACHED') {
        await refreshMonthlyVideos();
        if (generation !== thisGeneration) return;

        const tooFewCredits = showCreditsRefusal(monthlyVideos);
        refuse(tooFewCredits ?? result.error, canTellRefusal);
        return;
      }

      if (result.code === 'LESSON_VIDEO_MONTHLY_LIMIT' || result.code === 'UPGRADE_REQUIRED') {
        await showRefusedByLimit(videoBefore, result.error);
        return;
      }

      if (REFUSALS_OF_REQUEST.includes(result.code ?? '')) {
        refuse(result.error, canTellRefusal);
        return;
      }

      if (result.code === 'LESSON_VIDEO_IN_PROGRESS') {
        requestedVideoId = videoBefore;
        resetStudio();
        await load();
        return;
      }

      if (result.code === 'IDEMPOTENCY_CONFLICT' || result.code === 'LESSON_VIDEO_VOICE_FAILED') {
        snackbar.error(result.error);
        resetStudio();
        await load();
        return;
      }

      if (result.code === LESSON_VIDEO_STREAM_ENDED) {
        resetStudio();
        await load();
        if (loadState !== 'being-made') showGeneratedOrFailure(newestBefore, result.error);
        return;
      }

      if (stageStarted && tellsMaking) {
        brokenOff = { force };
        studio?.ingest?.({ event: 'error', data: { message: t.get('lesson_video.state.error') } });
        return;
      }

      if (canTellRefusal) {
        studio?.ingest?.({ event: 'error', data: { message: result.error || t.get('lesson_video.state.error') } });
        return;
      }

      error = result.error || t.get('lesson_video.state.error');
      resetStudio();
      loadState = 'unavailable';
      return;
    }

    regenerationKey = null;
    onVideoChange?.();
    void refreshMonthlyVideos();

    if (adopted && studio?.ingest) {
      adoptGeneratedVideo(adopted);
      return;
    }

    resetStudio();
    await load();
  }

  /** Gives the reason where the teacher asked, in a studio that has a place for it, and closes any other. */
  function refuse(reason: string, canTell: boolean) {
    if (canTell) {
      refusal = reason;
      return;
    }

    snackbar.error(reason);
    handleOpenChange(false);
  }

  /** Nothing was made, so what the teacher had on screen stays or comes back, with the reason on top. */
  async function showRefusedByLimit(videoBefore: string | undefined, message: string) {
    regenerationKey = null;

    if (videoExists) {
      await refreshMonthlyVideos();
    } else {
      const chosenTheme = theme;
      requestedVideoId = videoBefore;
      resetStudio();
      await load();

      if (!videoExists) {
        theme = chosenTheme;
        if (studio) setAttributeValue(studio, 'theme', theme ?? null);
      }
    }

    if (!showLessonVideoLimit(monthlyVideos)) snackbar.error(message);
  }

  async function readNewestVideoId(): Promise<string | undefined> {
    const newest = await readLessonVideo(courseId, lessonId, language);

    return newest.state === 'ready' ? newest.video.videoId : undefined;
  }

  /** After a generation whose end never arrived: the video it made is on screen by now, or it failed. */
  function showGeneratedOrFailure(newestBefore: string | undefined, message: string) {
    if (!videoId || videoId === newestBefore) {
      snackbar.error(message);
      return;
    }

    regenerationKey = null;
    onVideoChange?.();
  }

  function confirmRegenerate() {
    regenerateOpen = false;

    if (!open) {
      regenerateOnLoad = true;
      handleOpenChange(true);
      return;
    }

    void generate(true);
  }

  /** Re-reads the video without touching the stage, so an attach or a block removal shows up. */
  async function syncWithLesson() {
    if (!open || generating || loadState === 'being-made') return;

    const loadAtStart = latestLoad;
    const result = await readLessonVideo(courseId, lessonId, language, videoId);
    if (loadAtStart !== latestLoad || generating) return;

    keepMonthlyVideos(result);
    refusal = undefined;
    if (result.state !== 'ready') return;

    readInLesson = result.video.inLesson;
    if (result.video.videoId !== videoId) return;

    status = result.video.status;
    if (studio) setAttributeValue(studio, 'status', status);
  }

  async function setPublished(action: 'approve' | 'unpublish', shownVideoId?: string) {
    const result = await setLessonVideoPublished(courseId, lessonId, action, language, shownVideoId);

    if (!result.ok) {
      snackbar.error(result.error);
      return;
    }

    if (videoId === shownVideoId) {
      status = result.status;
      if (studio) {
        setAttributeValue(studio, 'status', status);
        setAttributeValue(studio, 'token', result.token);
      }
    }
    onVideoChange?.(
      shownVideoId && !open ? { videoId: shownVideoId, status: result.status, token: result.token } : undefined
    );
    snackbar.success(
      action === 'approve' ? t.get('lesson_video.snackbar.published') : t.get('lesson_video.snackbar.unpublished')
    );
  }

  async function addToLibrary() {
    if (!courseId) return;

    const result = await addLessonVideoToLibrary(courseId, lessonId, language, videoId);
    if (!result.ok) {
      snackbar.error(result.error);
      return;
    }

    const addedMessage = result.isPublished ? 'added_to_library' : 'added_to_library_draft';
    snackbar.success(`lesson_video.snackbar.${result.created ? addedMessage : 'already_in_library'}`);
  }

  async function saveToLesson() {
    if (!courseId) return;

    const savedLanguage = language;
    const result = await attachLessonVideoToLesson(courseId, lessonId, savedLanguage);

    if (!result.ok) {
      snackbar.error(result.error);
      return;
    }

    snackbar.success(
      result.created ? t.get('lesson_video.snackbar.saved_to_lesson') : t.get('lesson_video.snackbar.already_in_lesson')
    );

    if (language === savedLanguage) readInLesson = true;
    onVideoChange?.();
  }

  async function changeTheme(value: string) {
    theme = value;
    if (studio) setAttributeValue(studio, 'theme', theme);

    if (!videoExists) return;

    const result = await saveLessonVideoSettings(courseId, lessonId, { theme }, language, videoId);

    if (!result.ok) snackbar.error(result.error);
    if (!open) onVideoChange?.();
  }

  /** The switch stays off until the video has its voice, so a failure leaves the browser's voice as it was. */
  async function addStudioVoice(shownVideoId: string) {
    voicingVideoId = shownVideoId;

    const result = await addLessonVideoStudioVoice(courseId, lessonId, language, shownVideoId);

    if (voicingVideoId === shownVideoId) voicingVideoId = undefined;

    if (!result.ok) {
      const isShortOfCredits = result.code === 'TOKEN_LIMIT_REACHED';
      if (isShortOfCredits) await refreshMonthlyVideos();
      const tooFewCredits = isShortOfCredits ? showCreditsRefusal(monthlyVideos) : undefined;
      snackbar.error(tooFewCredits ?? result.error);
      return;
    }

    if (videoId === shownVideoId) {
      voice = true;
      if (studio) {
        setAttributeValue(studio, 'voice', 'cloud');
        setAttributeValue(studio, 'token', result.token);
      }
    }
    if (!open || videoId !== shownVideoId) onVideoChange?.();
  }

  async function changeVoice(enabled: boolean) {
    if (enabled && videoExists && videoId) return addStudioVoice(videoId);

    voice = enabled;
    if (studio) setAttributeValue(studio, 'voice', voice ? 'cloud' : 'browser');

    if (!videoExists) return;

    const result = await saveLessonVideoSettings(courseId, lessonId, { voice }, language, videoId);

    if (!result.ok) snackbar.error(result.error);
    if (!open) onVideoChange?.();
  }

  $effect(() => {
    snackbarMovesToBottom.set(open);

    return () => snackbarMovesToBottom.set(false);
  });

  $effect(() => {
    if (studio) {
      applyLesson(studio);
    }
  });

  /** Tells the lesson now, and again when a save that was still on its way at closing lands. */
  function reportVideoChange() {
    onVideoChange?.();
    stopWatchingRequests?.();
    stopWatchingRequests = playerOrigin ? watchRequestsInFlight(playerOrigin, () => onVideoChange?.()) : null;
  }

  function resetStudio() {
    brokenOff = null;
    clearEditToken();
    onImagePicked = null;
    container?.replaceChildren();
    studio = null;
  }

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      latestLoad += 1;
      generation?.abort();
      generation = null;
      generating = false;
      regenerationKey = null;
      resetStudio();
      reportVideoChange();
    }

    if (isOpen) void load();
    onOpenChange?.(isOpen);
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open) return;
    if (event.defaultPrevented) return;

    const target = event.target instanceof Element ? event.target : null;

    if (target?.closest('[role="menu"],[role="listbox"],[role="dialog"],[data-state="open"]')) return;

    handleOpenChange(false);
  }

  onMount(() => {
    window.addEventListener('focus', syncWithLesson);

    return () => {
      window.removeEventListener('focus', syncWithLesson);
      generation?.abort();
      stopWatchingRequests?.();
      clearEditToken();
    };
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<Dialog.Root bind:open={regenerateOpen}>
  <Dialog.Content class="ui:z-dialog-elevated">
    <Dialog.Header>
      <Dialog.Title>{$t('lesson_video.regenerate.title')}</Dialog.Title>
      <Dialog.Description
        >{$t(courseId ? 'lesson_video.regenerate.body' : 'lesson_video.regenerate.body_own_text')}</Dialog.Description
      >
    </Dialog.Header>
    {#if videosLeft}
      <p class="ui:text-muted-foreground text-sm">{videosLeft}</p>
    {/if}
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (regenerateOpen = false)}>{$t('lesson_video.action.cancel')}</Button>
      <Button onclick={confirmRegenerate}>{$t('lesson_video.regenerate.confirm')}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

{#if open}
  <div
    class="ui:bg-background ui:z-modal fixed inset-0 flex h-screen w-screen flex-col overflow-hidden"
    role="dialog"
    aria-modal="true"
    aria-label={t.get('lesson_video.studio.title')}
  >
    {#if !studioRowVisible}
      <header class="ui:border-border flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <Button
          variant="ghost"
          size="icon-sm"
          onclick={() => handleOpenChange(false)}
          aria-label={$t(courseId ? 'lesson_video.dig_deeper.back' : 'lesson_video.action.back_to_media')}
          title={$t(courseId ? 'lesson_video.dig_deeper.back' : 'lesson_video.action.back_to_media')}
        >
          <ArrowLeftIcon class="ui:size-4" />
        </Button>
        <p class="truncate text-sm font-medium" title={lessonTitle}>{lessonTitle}</p>
      </header>
    {:else if !studioHasSettings}
      <div class="ui:border-border flex h-12 shrink-0 items-center gap-3 border-b px-3">
        <label class="flex items-center gap-2 text-sm">
          <Switch checked={voice || addingVoice} disabled={addingVoice} onCheckedChange={changeVoice} />
          <span class="ui:text-muted-foreground" role="status">
            {addingVoice ? $t('lesson_video.state.adding_voice') : $t('lesson_video.studio.voice')}
          </span>
        </label>
        {#if videoExists && canRegenerate}
          <Button variant="outline" size="sm" disabled={generating || addingVoice} onclick={openRegenerate}>
            <RefreshCwIcon class="ui:size-4" />
            {$t('lesson_video.action.regenerate')}
          </Button>
        {/if}
      </div>
    {/if}

    <div class="relative min-h-0 flex-1">
      {#if loadState === 'unconfigured'}
        <div class="flex h-full items-center justify-center px-6">
          <p class="ui:text-muted-foreground text-sm">{$t('lesson_video.state.unconfigured')}</p>
        </div>
      {:else if loadState === 'unavailable'}
        <div class="flex h-full flex-col items-center justify-center gap-4 px-6">
          <p class="ui:text-muted-foreground max-w-md text-center text-sm">
            {error || $t('lesson_video.state.unavailable')}
          </p>
          <Button variant="outline" onclick={() => void load()}>{$t('lesson_video.action.retry')}</Button>
        </div>
      {:else}
        <div bind:this={container} class="h-full w-full" class:hidden={!showStudio}></div>

        {#if stageCovered}
          <div class="ui:bg-background absolute inset-0 flex flex-col items-center justify-center gap-3">
            <Spinner />
            {#if generating}
              <p class="ui:text-muted-foreground text-sm">{$t('lesson_video.state.generating')}</p>
            {:else if loadState === 'being-made'}
              <p class="ui:text-muted-foreground max-w-md px-6 text-center text-sm" role="status">
                {$t('lesson_video.state.being_made')}
              </p>
            {/if}
          </div>
        {/if}

        {#if playerFailed}
          <div class="ui:bg-background absolute inset-0 flex flex-col items-center justify-center gap-4 px-6">
            <p class="ui:text-muted-foreground text-sm">{$t('lesson_video.state.player_failed')}</p>
            <Button variant="outline" onclick={() => void load()}>{$t('lesson_video.action.retry')}</Button>
          </div>
        {/if}
      {/if}
    </div>
  </div>
{/if}

{#snippet freePictures()}
  {#if pictureRequest}
    <FreePictures request={pictureRequest} onDone={closePickerOf} />
  {/if}
{/snippet}

{#if onImagePicked}
  <ImagePicker
    open
    title={$t('lesson_video.free_pictures.title')}
    hasLink={false}
    hasSteadyHeight
    onPick={handleImagePicked}
    onClose={() => (onImagePicked = null)}
    extraTab={pictureRequest ? { label: $t('lesson_video.free_pictures.tab'), content: freePictures } : undefined}
  />
{/if}

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import XIcon from '@lucide/svelte/icons/x';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Spinner } from '@cio/ui/base/spinner';
  import * as Select from '@cio/ui/base/select';
  import { Switch } from '@cio/ui/base/switch';
  import { snackbar } from '$features/ui/snackbar/store';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { snackbarMovesToBottom } from '$features/ui/snackbar/store';
  import { untrack } from 'svelte';
  import { t } from '$lib/utils/functions/translations';
  import ImagePicker from '$features/block/components/image/image-picker.svelte';
  import type { ImagePickerProps } from '$features/block/utils/types';

  import {
    addLessonVideoStudioVoice,
    attachLessonVideoToLesson,
    fetchLessonVideoEditToken,
    generateLessonVideo,
    readLessonVideo,
    saveLessonVideoSettings,
    setLessonVideoPublished,
    type LessonVideoStatus
  } from '../utils/client';
  import { watchRequestsInFlight } from '../utils/in-flight';
  import { lessonVideoInLesson } from '../utils/in-lesson';
  import { toLessonVideoImage } from '../utils/picked-image';
  import { loadLessonVideoPlayer } from '../utils/player-loader';
  import {
    DEFAULT_LESSON_VIDEO_THEME,
    LESSON_VIDEO_LANGUAGE_OPTIONS,
    LESSON_VIDEO_STUDIO_ELEMENT_TAG,
    LESSON_VIDEO_THEME_OPTIONS,
    type LessonVideoElement,
    type LessonVideoShown,
    type LessonVideoStudioActionDetail,
    type LessonVideoTheme
  } from '../utils/types';

  interface Props {
    courseId: string;
    lessonId: string;
    lessonTitle?: string;
    courseTitle?: string;
    lessonHref?: string;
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
    courseTitle = '',
    lessonHref = '',
    language: initialLanguage = 'en',
    open = $bindable(false),
    onOpenChange,
    onVideoChange,
    videoBlockLanguages
  }: Props = $props();

  type State = 'loading' | 'missing' | 'ready' | 'unconfigured' | 'unavailable';
  type LessonVideoAdopted = { videoId: string; token: string; status: LessonVideoStatus };

  let state = $state<State>('loading');
  let playerOrigin = $state('');
  let error = $state('');
  let generating = $state(false);
  let publishing = $state(false);
  let addingVoice = $state(false);
  let playerFailed = $state(false);
  /** True once the element has an event to draw, so the cover lifts as it starts rather than at `done`. */
  let stageStarted = $state(false);
  let status = $state<LessonVideoStatus | null>(null);
  let language = $state(initialLanguage);
  let theme = $state<LessonVideoTheme>(DEFAULT_LESSON_VIDEO_THEME);
  let voice = $state(true);
  let videoExists = $state(false);
  let readInLesson = $state(false);
  let regenerateOpen = $state(false);
  let regenerationKey = $state<string | null>(null);
  let onImagePicked = $state.raw<LessonVideoStudioActionDetail['onPick'] | null>(null);

  let container = $state<HTMLDivElement | null>(null);
  let studio = $state<LessonVideoElement | null>(null);
  let generation: AbortController | null = null;
  let editTokenTimer: ReturnType<typeof setTimeout> | null = null;
  /** The video on screen, so publishing names it instead of a newer one made meanwhile. */
  let videoId: string | undefined;
  let regenerateOnLoad = false;
  /** Counts loads, so an answer for a language the teacher has left is dropped. */
  let latestLoad = 0;
  let stopWatchingRequests: (() => void) | null = null;

  const showStudio = $derived(state === 'ready' || state === 'missing' || generating);

  const stageCovered = $derived(state === 'loading' || (generating && !videoExists && !stageStarted));
  /** The studio element brings its own title, state and Close; the bar closes only while that row is out of sight. */
  const studioRowVisible = $derived(Boolean(studio) && showStudio && !stageCovered && !playerFailed);

  /**
   * What the lesson holds right now. The page passes its block list, unsaved edits included, so a
   * block the teacher just removed stops counting before the server agrees; without a list the
   * video read's own answer is all there is.
   */
  const inLesson = $derived(
    lessonVideoInLesson({ blockLanguages: videoBlockLanguages, language, videoExists, readInLesson })
  );
  const themeLabelKey = $derived(LESSON_VIDEO_THEME_OPTIONS.find((option) => option.value === theme)?.labelKey ?? '');
  const statusLabel = $derived(
    status === 'published' ? t.get('lesson_video.status.published') : t.get('lesson_video.status.draft')
  );

  /** Opens the studio on the lesson's video in one language. */
  export function openVideo(videoLanguage: string) {
    language = videoLanguage;
    handleOpenChange(true);
  }

  /** Asks before making a new video in one language. The studio opens once the teacher confirms. */
  export function askToRegenerate(videoLanguage: string) {
    language = videoLanguage;
    regenerateOpen = true;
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

      const element = document.createElement(LESSON_VIDEO_STUDIO_ELEMENT_TAG) as LessonVideoElement;
      element.className = 'block h-full w-full';
      setAttributeValue(element, 'theme', theme);
      setAttributeValue(element, 'voice', voice ? 'cloud' : 'browser');
      setAttributeValue(element, 'language', language);
      setAttributeValue(element, 'image-picker', '');
      applyBreadcrumb(element);
      applyInLesson(element);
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

    const editToken = await fetchLessonVideoEditToken(courseId, lessonId, language);

    if (!editToken || !studio) return;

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

  function applyInLesson(element: LessonVideoElement) {
    setAttributeValue(element, 'in-lesson', inLesson ? '' : null);
  }

  function applyBreadcrumb(element: LessonVideoElement) {
    const breadcrumb: [string, string][] = [
      ['lesson-title', lessonTitle],
      ['course-title', courseTitle],
      ['lesson-href', lessonHref]
    ];

    for (const [name, value] of breadcrumb) {
      setAttributeValue(element, name, value || null);
    }
  }

  function handleStudioAction(event: Event) {
    const { action, onPick } = (event as CustomEvent<LessonVideoStudioActionDetail | null>).detail ?? {};

    if (action === 'generate') void generate();
    if (action === 'publish') void setPublished('approve', videoId);
    if (action === 'unpublish') void setPublished('unpublish', videoId);
    if (action === 'save') void saveToLesson();
    if (action === 'close') handleOpenChange(false);
    if (action === 'pick-image') onImagePicked = onPick ?? null;
  }

  const handleImagePicked: ImagePickerProps['onPick'] = ([image], photo) => {
    if (image) onImagePicked?.(toLessonVideoImage(image.url, photo));
    onImagePicked = null;
  };

  async function load() {
    const shouldRegenerate = regenerateOnLoad;
    regenerateOnLoad = false;
    state = 'loading';
    error = '';

    const readingLanguage = untrack(() => language);
    latestLoad += 1;
    const thisLoad = latestLoad;
    const result = await readLessonVideo(courseId, lessonId, readingLanguage);
    if (thisLoad !== latestLoad) return;

    if (result.state === 'unconfigured') {
      state = 'unconfigured';
      return;
    }

    if (result.state === 'missing') {
      playerOrigin = result.playerOrigin;
      clearVideo();
      state = 'missing';

      await tick();
      if (!studio) await mountStudio();
      return;
    }

    if (result.state === 'unavailable') {
      clearVideo();
      error = result.error;
      state = 'unavailable';
      return;
    }

    playerOrigin = result.video.playerOrigin;
    theme = (result.video.theme as LessonVideoTheme) ?? DEFAULT_LESSON_VIDEO_THEME;
    voice = result.video.voice ?? true;

    if (shouldRegenerate) {
      clearVideo();
      await generate(true);
      return;
    }

    status = result.video.status;
    videoExists = true;
    videoId = result.video.videoId;
    readInLesson = result.video.inLesson;
    state = 'ready';

    await tick();

    if (!studio) await mountStudio(result.video.playback.token);
    else setAttributeValue(studio, 'token', result.video.playback.token);
  }

  /** The token and status a finished generation leaves behind, or null when the frame is unusable. */
  function readDoneFrame(data: Record<string, unknown>): LessonVideoAdopted | null {
    const playback = data.playback as { token?: unknown } | null | undefined;
    const token = typeof playback?.token === 'string' ? playback.token : '';
    const nextStatus = data.status;
    const nextVideoId = typeof data.videoId === 'string' ? data.videoId : '';

    if (!token || !nextVideoId || (nextStatus !== 'draft' && nextStatus !== 'published')) return null;

    return { videoId: nextVideoId, token, status: nextStatus };
  }

  /**
   * Adopts a video the element has already drawn: the token lets it resume the same video later,
   * and nothing here remounts the element or resets what the teacher is watching.
   */
  function adoptGeneratedVideo(adopted: LessonVideoAdopted) {
    videoExists = true;
    videoId = adopted.videoId;
    status = adopted.status;
    state = 'ready';

    if (studio) {
      setAttributeValue(studio, 'token', adopted.token);
      setAttributeValue(studio, 'status', status);
    }

    void refreshEditToken();
  }

  async function generate(force = false) {
    if (force && !regenerationKey) regenerationKey = crypto.randomUUID();

    generation?.abort();
    generation = new AbortController();
    generating = true;
    stageStarted = false;
    error = '';

    await tick();
    if (!studio) await mountStudio();

    let adopted: LessonVideoAdopted | null = null;

    const result = await generateLessonVideo(courseId, lessonId, {
      theme,
      voice,
      language,
      force,
      regenerationKey: force ? (regenerationKey ?? undefined) : undefined,
      signal: generation.signal,
      onEvent: (event) => {
        studio?.ingest?.({ event: event.event, data: event.data });

        if (event.event === 'op' || event.event === 'clip') stageStarted = true;
        if (event.event === 'done') adopted = readDoneFrame(event.data);
      }
    });

    generating = false;

    if (!result.ok) {
      if (result.code === 'TOKEN_LIMIT_REACHED') {
        snackbar.error(t.get('lesson_video.state.out_of_credits'));
        openLimitReachedPrompt('aiTokens');
        handleOpenChange(false);
        return;
      }

      if (result.code === 'VALIDATION_ERROR') {
        snackbar.error(result.error);
        handleOpenChange(false);
        return;
      }

      if (result.code === 'IDEMPOTENCY_CONFLICT' || result.code === 'LESSON_VIDEO_VOICE_FAILED') {
        snackbar.error(result.error);
        resetStudio();
        await load();
        return;
      }

      error = result.error || t.get('lesson_video.state.error');
      resetStudio();
      state = 'unavailable';
      return;
    }

    regenerationKey = null;
    onVideoChange?.();

    if (adopted && studio?.ingest) {
      adoptGeneratedVideo(adopted);
      return;
    }

    resetStudio();
    await load();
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
    if (!open || generating) return;

    const loadAtStart = latestLoad;
    const result = await readLessonVideo(courseId, lessonId, language);
    if (loadAtStart !== latestLoad || generating || result.state !== 'ready') return;

    readInLesson = result.video.inLesson;
    if (result.video.videoId !== videoId) return;

    status = result.video.status;
    if (studio) setAttributeValue(studio, 'status', status);
  }

  async function setPublished(action: 'approve' | 'unpublish', shownVideoId?: string) {
    publishing = true;

    const result = await setLessonVideoPublished(courseId, lessonId, action, language, shownVideoId);

    publishing = false;

    if (!result.ok) {
      snackbar.error(result.error);
      return;
    }

    status = result.status;
    if (studio) {
      setAttributeValue(studio, 'status', status);
      setAttributeValue(studio, 'token', result.token);
    }
    onVideoChange?.(
      shownVideoId && !open ? { videoId: shownVideoId, status: result.status, token: result.token } : undefined
    );
    snackbar.success(
      action === 'approve' ? t.get('lesson_video.snackbar.published') : t.get('lesson_video.snackbar.unpublished')
    );
  }

  async function saveToLesson() {
    const result = await attachLessonVideoToLesson(courseId, lessonId, language);

    if (!result.ok) {
      snackbar.error(result.error);
      return;
    }

    snackbar.success(
      result.created ? t.get('lesson_video.snackbar.saved_to_lesson') : t.get('lesson_video.snackbar.already_in_lesson')
    );

    if (result.created) readInLesson = true;
    onVideoChange?.();
  }

  async function changeTheme(value: string) {
    theme = value as LessonVideoTheme;
    if (studio) setAttributeValue(studio, 'theme', theme);

    if (!videoExists) return;

    const result = await saveLessonVideoSettings(courseId, lessonId, { theme }, language);

    if (!result.ok) snackbar.error(result.error);
    if (!open) onVideoChange?.();
  }

  /** The switch stays off until the video has its voice, so a failure leaves the browser's voice as it was. */
  async function addStudioVoice(shownVideoId: string) {
    addingVoice = true;

    const result = await addLessonVideoStudioVoice(courseId, lessonId, language, shownVideoId);

    addingVoice = false;

    if (!result.ok) {
      snackbar.error(result.error);
      if (result.code === 'TOKEN_LIMIT_REACHED') openLimitReachedPrompt('aiTokens');
      return;
    }

    voice = true;
    if (studio) {
      setAttributeValue(studio, 'voice', 'cloud');
      setAttributeValue(studio, 'token', result.token);
    }
    if (!open) onVideoChange?.();
  }

  async function changeVoice(enabled: boolean) {
    if (enabled && videoExists && videoId) return addStudioVoice(videoId);

    voice = enabled;
    if (studio) setAttributeValue(studio, 'voice', voice ? 'cloud' : 'browser');

    if (!videoExists) return;

    const result = await saveLessonVideoSettings(courseId, lessonId, { voice }, language);

    if (!result.ok) snackbar.error(result.error);
    if (!open) onVideoChange?.();
  }

  /**
   * A different language is a different video, so the element is rebuilt rather than re-pointed:
   * whatever is unsaved belongs to the language the teacher was reading, and must not land in the
   * other language's script.
   */
  async function changeLanguage(value: string) {
    language = value;

    if (!open) return;

    resetStudio();
    await load();
  }

  $effect(() => {
    if (open) void load();
  });

  $effect(() => {
    snackbarMovesToBottom.set(open);

    return () => snackbarMovesToBottom.set(false);
  });

  $effect(() => {
    if (studio) {
      applyBreadcrumb(studio);
      applyInLesson(studio);
    }
  });

  /** Tells the lesson now, and again when a save that was still on its way at closing lands. */
  function reportVideoChange() {
    onVideoChange?.();
    stopWatchingRequests?.();
    stopWatchingRequests = playerOrigin ? watchRequestsInFlight(playerOrigin, () => onVideoChange?.()) : null;
  }

  function resetStudio() {
    clearEditToken();
    onImagePicked = null;
    container?.replaceChildren();
    studio = null;
  }

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      generation?.abort();
      regenerationKey = null;
      resetStudio();
      reportVideoChange();
    }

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
      <Dialog.Description>{$t('lesson_video.regenerate.body')}</Dialog.Description>
    </Dialog.Header>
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
    <header class="ui:border-border flex shrink-0 flex-wrap items-center gap-3 border-b px-3 py-2">
      {#if videoExists}
        <span class="sr-only">{statusLabel}</span>
      {/if}

      <div class="flex flex-wrap items-center gap-3 text-sm" aria-label={$t('lesson_video.studio.settings')}>
        <div class="flex items-center gap-2">
          <span class="ui:text-muted-foreground">{$t('lesson_video.studio.theme')}</span>
          <Select.Root type="single" value={theme} onValueChange={changeTheme}>
            <Select.Trigger class="w-36">{$t(themeLabelKey)}</Select.Trigger>
            <Select.Content>
              {#each LESSON_VIDEO_THEME_OPTIONS as option (option.value)}
                <Select.Item value={option.value}>{$t(option.labelKey)}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        </div>

        <div class="flex items-center gap-2">
          <span class="ui:text-muted-foreground">{$t('lesson_video.studio.language')}</span>
          <Select.Root
            type="single"
            value={language}
            onValueChange={changeLanguage}
            disabled={generating || addingVoice}
          >
            <Select.Trigger class="w-32">{language.toUpperCase()}</Select.Trigger>
            <Select.Content>
              {#each LESSON_VIDEO_LANGUAGE_OPTIONS as option (option.value)}
                <Select.Item value={option.value}>{option.label}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        </div>

        <label class="flex items-center gap-2" title={$t('lesson_video.studio.voice_hint')}>
          <Switch checked={voice || addingVoice} disabled={addingVoice} onCheckedChange={changeVoice} />
          <span class="ui:text-muted-foreground" role="status">
            {addingVoice ? $t('lesson_video.state.adding_voice') : $t('lesson_video.studio.voice')}
          </span>
          {#if addingVoice}
            <Spinner class="ui:size-4" />
          {/if}
        </label>
      </div>

      {#if state === 'missing' && !studio}
        <Button size="sm" disabled={generating} onclick={() => void generate()}>
          {#if generating}
            <Spinner class="ui:size-4" />
          {:else}
            <RefreshCwIcon class="ui:size-4" />
          {/if}
          {$t('lesson_video.action.generate')}
        </Button>
      {:else if state === 'ready' && videoExists}
        <Button
          variant="outline"
          size="sm"
          disabled={generating || addingVoice}
          onclick={() => (regenerateOpen = true)}
        >
          {#if generating}
            <Spinner class="ui:size-4" />
          {:else}
            <RefreshCwIcon class="ui:size-4" />
          {/if}
          {$t('lesson_video.action.regenerate')}
        </Button>
      {/if}

      {#if !studioRowVisible}
        <Button
          variant="outline"
          size="icon"
          class="ml-auto"
          onclick={() => handleOpenChange(false)}
          aria-label={$t('lesson_video.action.close')}
        >
          <XIcon class="ui:size-4" />
        </Button>
      {/if}
    </header>

    <div class="relative min-h-0 flex-1">
      {#if state === 'unconfigured'}
        <div class="flex h-full items-center justify-center px-6">
          <p class="ui:text-muted-foreground text-sm">{$t('lesson_video.state.unconfigured')}</p>
        </div>
      {:else if state === 'unavailable'}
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
            {/if}
          </div>
        {/if}

        {#if playerFailed}
          <div class="ui:bg-background absolute inset-0 flex items-center justify-center px-6">
            <p class="ui:text-muted-foreground text-sm">{$t('lesson_video.state.player_failed')}</p>
          </div>
        {/if}
      {/if}
    </div>
  </div>
{/if}

{#if onImagePicked}
  <ImagePicker open onPick={handleImagePicked} onClose={() => (onImagePicked = null)} />
{/if}

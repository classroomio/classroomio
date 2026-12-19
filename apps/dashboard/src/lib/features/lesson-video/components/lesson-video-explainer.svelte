<script lang="ts">
  import { onMount, tick } from 'svelte';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { t } from '$lib/utils/functions/translations';

  import {
    generateLessonVideo,
    readLessonVideo,
    setLessonVideoPublished,
    type LessonVideoStatus
  } from '../utils/client';
  import { loadLessonVideoPlayer } from '../utils/player-loader';
  import {
    DEFAULT_LESSON_VIDEO_THEME,
    LESSON_VIDEO_ELEMENT_TAG,
    LESSON_VIDEO_THEME_OPTIONS,
    type LessonVideoElement,
    type LessonVideoEvent,
    type LessonVideoTheme
  } from '../utils/types';

  interface Props {
    courseId: string;
    lessonId: string;
    language?: string;
    open?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
    onStatusChange?: (status: LessonVideoStatus | null) => void;
  }

  let { courseId, lessonId, language = 'en', open = $bindable(false), onOpenChange, onStatusChange }: Props = $props();

  type State = 'loading' | 'missing' | 'ready' | 'unconfigured' | 'unavailable';

  let state = $state<State>('loading');
  let playerOrigin = $state('');
  let error = $state('');
  let generating = $state(false);
  let playerFailed = $state(false);
  let status = $state<LessonVideoStatus | null>(null);
  let publishing = $state(false);

  let container = $state<HTMLDivElement | null>(null);
  let player = $state<LessonVideoElement | null>(null);
  let theme = $state<LessonVideoTheme>(DEFAULT_LESSON_VIDEO_THEME);
  let generation: AbortController | null = null;

  const showPlayer = $derived(state === 'ready' || generating);

  async function mountPlayer(playbackToken?: string) {
    if (!container || !playerOrigin) return;

    playerFailed = false;

    try {
      await loadLessonVideoPlayer(playerOrigin);

      const element = document.createElement(LESSON_VIDEO_ELEMENT_TAG) as LessonVideoElement;
      element.setAttribute('theme', theme);
      if (playbackToken) element.setAttribute('token', playbackToken);

      container.replaceChildren(element);
      player = element;
    } catch {
      playerFailed = true;
    }
  }

  async function load() {
    state = 'loading';
    error = '';

    let result = await readLessonVideo(courseId, lessonId, language);

    if (result.state === 'unavailable') result = await readLessonVideo(courseId, lessonId, language);

    if (result.state === 'unconfigured') {
      onStatusChange?.(null);
      state = 'unconfigured';
      return;
    }

    if (result.state === 'missing') {
      playerOrigin = result.playerOrigin;
      state = 'missing';
      return;
    }

    if (result.state === 'unavailable') {
      error = result.error;
      state = 'unavailable';
      return;
    }

    playerOrigin = result.video.playerOrigin;
    status = result.video.status;
    onStatusChange?.(status);
    state = 'ready';

    await tick();
    if (!player) await mountPlayer(result.video.playback.token);
  }

  async function generate(force = false) {
    generation?.abort();
    generation = new AbortController();
    generating = true;
    error = '';

    await tick();
    await mountPlayer();

    const result = await generateLessonVideo(courseId, lessonId, {
      theme,
      language,
      force,
      signal: generation.signal,
      onEvent: (event: LessonVideoEvent) => player?.ingest?.(event)
    });

    generating = false;

    if (!result.ok) {
      if (result.error) {
        error = result.error;
        state = 'unavailable';
      }
      return;
    }

    status = 'draft';
    onStatusChange?.(status);
    state = 'ready';
  }

  async function setPublished(action: 'approve' | 'unpublish') {
    publishing = true;

    const result = await setLessonVideoPublished(courseId, lessonId, action, language);

    publishing = false;

    if (!result.ok) {
      error = result.error;
      state = 'unavailable';
      return;
    }

    status = result.status;
    onStatusChange?.(status);
  }

  $effect(() => {
    if (open) void load();
  });

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) {
      generation?.abort();
      container?.replaceChildren();
      player = null;
    }

    onOpenChange?.(isOpen);
  }

  onMount(() => () => generation?.abort());
</script>

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
  <Dialog.Content class="ui:max-w-5xl">
    <Dialog.Header>
      <Dialog.Title>{$t('lesson_video.dialog.title')}</Dialog.Title>
      <Dialog.Description>{$t('lesson_video.dialog.description')}</Dialog.Description>
    </Dialog.Header>

    {#if state === 'loading'}
      <div class="ui:flex ui:h-64 ui:items-center ui:justify-center">
        <Spinner />
      </div>
    {:else if state === 'unconfigured'}
      <p class="ui:text-muted-foreground ui:text-sm">{$t('lesson_video.state.unconfigured')}</p>
    {:else if state === 'unavailable'}
      <div class="ui:flex ui:h-64 ui:flex-col ui:items-center ui:justify-center ui:gap-3">
        <p class="ui:text-muted-foreground ui:text-sm">{error || $t('lesson_video.state.unavailable')}</p>
        <Button
          variant="outline"
          onclick={() => {
            void load();
          }}
        >
          {$t('lesson_video.action.retry')}
        </Button>
      </div>
    {:else}
      {#if state === 'missing' && !generating}
        <div class="ui:flex ui:flex-col ui:gap-4 ui:py-10">
          <p class="ui:text-muted-foreground ui:text-sm">{$t('lesson_video.state.empty')}</p>

          <div class="ui:flex ui:flex-wrap ui:items-center ui:gap-2">
            <span class="ui:text-muted-foreground ui:text-sm">{$t('lesson_video.theme.label')}</span>
            {#each LESSON_VIDEO_THEME_OPTIONS as option (option.value)}
              <Button
                size="sm"
                variant={theme === option.value ? 'default' : 'outline'}
                onclick={() => (theme = option.value)}
              >
                {$t(option.labelKey)}
              </Button>
            {/each}
          </div>

          <Button
            onclick={() => {
              void generate();
            }}
          >
            {$t('lesson_video.action.generate')}
          </Button>
        </div>
      {/if}

      {#if showPlayer}
        {#if playerFailed}
          <div class="ui:flex ui:h-64 ui:flex-col ui:items-center ui:justify-center ui:gap-3">
            <p class="ui:text-muted-foreground ui:text-sm">{$t('lesson_video.state.player_failed')}</p>
            <Button
              variant="outline"
              onclick={() => {
                void generate(true);
              }}
            >
              {$t('lesson_video.action.regenerate')}
            </Button>
          </div>
        {:else}
          <div class="ui:flex ui:items-center ui:justify-center ui:rounded-lg ui:border ui:bg-muted/40 ui:p-2">
            <div bind:this={container} class="ui:w-full"></div>
          </div>
        {/if}

        {#if generating}
          <p class="ui:text-muted-foreground ui:mt-3 ui:text-sm" aria-live="polite">
            {$t('lesson_video.state.generating')}
          </p>
        {:else if status}
          <div class="ui:mt-4 ui:flex ui:flex-wrap ui:items-center ui:gap-3">
            <span
              class="ui:rounded-full ui:border ui:px-2.5 ui:py-0.5 ui:text-xs"
              class:ui:text-muted-foreground={status === 'draft'}
            >
              {status === 'published' ? $t('lesson_video.status.published') : $t('lesson_video.status.draft')}
            </span>

            {#if status === 'draft'}
              <Button
                size="sm"
                loading={publishing}
                onclick={() => {
                  void setPublished('approve');
                }}
              >
                {$t('lesson_video.action.approve')}
              </Button>
            {:else}
              <Button
                size="sm"
                variant="outline"
                loading={publishing}
                onclick={() => {
                  void setPublished('unpublish');
                }}
              >
                {$t('lesson_video.action.unpublish')}
              </Button>
            {/if}
          </div>
        {/if}
      {/if}
    {/if}

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>{$t('lesson_video.action.close')}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { t } from '$lib/utils/functions/translations';

  import { lessonVideoApi } from '../api/lesson-video.svelte';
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
  }

  let { courseId, lessonId, language = 'en', open = $bindable(false), onOpenChange }: Props = $props();

  let container = $state<HTMLDivElement | null>(null);
  let player = $state<LessonVideoElement | null>(null);
  let theme = $state<LessonVideoTheme>(DEFAULT_LESSON_VIDEO_THEME);
  let playerFailed = $state(false);

  const status = $derived(lessonVideoApi.status);
  const showPlayer = $derived(status === 'ready' || lessonVideoApi.isGenerating);

  async function mountPlayer(playbackToken?: string) {
    const origin = lessonVideoApi.playerOrigin;
    if (!container || !origin) return;

    playerFailed = false;

    try {
      await loadLessonVideoPlayer(origin);

      const element = document.createElement(LESSON_VIDEO_ELEMENT_TAG) as LessonVideoElement;
      element.setAttribute('theme', theme);
      if (playbackToken) element.setAttribute('token', playbackToken);

      container.replaceChildren(element);
      player = element;
    } catch {
      playerFailed = true;
    }
  }

  function handleEvent(event: LessonVideoEvent) {
    player?.ingest?.(event);
  }

  async function generate(force = false) {
    await mountPlayer();
    await lessonVideoApi.generate(courseId, lessonId, { language, theme, force, onEvent: handleEvent });
  }

  $effect(() => {
    if (!open) return;

    void lessonVideoApi.load(courseId, lessonId, language);
  });

  $effect(() => {
    const video = lessonVideoApi.video;
    if (!open || status !== 'ready' || !video || player) return;

    void mountPlayer(video.playback.token);
  });

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) {
      lessonVideoApi.cancelGeneration();
      container?.replaceChildren();
      player = null;
    }

    onOpenChange?.(isOpen);
  }
</script>

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
  <Dialog.Content class="ui:max-w-5xl">
    <Dialog.Header>
      <Dialog.Title>{$t('lesson_video.dialog.title')}</Dialog.Title>
      <Dialog.Description>{$t('lesson_video.dialog.description')}</Dialog.Description>
    </Dialog.Header>

    {#if status === 'loading'}
      <div class="ui:flex ui:h-64 ui:items-center ui:justify-center">
        <Spinner />
      </div>
    {:else if status === 'unconfigured'}
      <p class="ui:text-muted-foreground ui:text-sm">{$t('lesson_video.state.unconfigured')}</p>
    {:else if status === 'unavailable'}
      <div class="ui:flex ui:h-64 ui:flex-col ui:items-center ui:justify-center ui:gap-3">
        <p class="ui:text-muted-foreground ui:text-sm">
          {lessonVideoApi.error || $t('lesson_video.state.unavailable')}
        </p>
        <Button variant="outline" onclick={() => lessonVideoApi.load(courseId, lessonId, language)}>
          {$t('lesson_video.action.retry')}
        </Button>
      </div>
    {:else}
      {#if status === 'missing' && !lessonVideoApi.isGenerating}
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

          <Button onclick={() => generate()}>{$t('lesson_video.action.generate')}</Button>
        </div>
      {/if}

      {#if showPlayer}
        {#if playerFailed}
          <div class="ui:flex ui:h-64 ui:flex-col ui:items-center ui:justify-center ui:gap-3">
            <p class="ui:text-muted-foreground ui:text-sm">{$t('lesson_video.state.unavailable')}</p>
            <Button variant="outline" onclick={() => generate(true)}>{$t('lesson_video.action.regenerate')}</Button>
          </div>
        {:else}
          <div class="ui:flex ui:items-center ui:justify-center ui:rounded-lg ui:border ui:bg-muted/40 ui:p-2">
            <div bind:this={container} class="ui:w-full"></div>
          </div>
        {/if}

        {#if lessonVideoApi.isGenerating}
          <p class="ui:text-muted-foreground ui:mt-3 ui:text-sm" aria-live="polite">
            {$t('lesson_video.state.generating')}
          </p>
        {/if}
      {/if}
    {/if}

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>{$t('lesson_video.action.close')}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

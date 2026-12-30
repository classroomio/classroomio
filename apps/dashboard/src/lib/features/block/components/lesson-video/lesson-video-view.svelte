<script lang="ts">
  import { tick } from 'svelte';
  import { IS_DIG_DEEPER_ENABLED } from '@cio/utils/constants/lesson-video';
  import { IS_AI_ENABLED } from '$lib/utils/constants/ai';
  import { t } from '$lib/utils/functions/translations';
  import { keepClearOfAskAi } from '$features/ai-assistant/utils/ask-ai-clearance';
  import DigDeeper from '$features/lesson-video/components/dig-deeper/dig-deeper.svelte';
  import { loadLessonVideoPlayer } from '$features/lesson-video/utils/player-loader';
  import { LESSON_VIDEO_ELEMENT_TAG, type LessonVideoElement } from '$features/lesson-video/utils/types';
  import { findBlockViewHost } from '../../utils/block-host';
  import type { BlockViewProps } from '../../utils/types';
  import { lessonVideoBlockMedia } from './lesson-video-utils';

  let { block }: BlockViewProps<'lesson_video'> = $props();

  let container = $state<HTMLDivElement | null>(null);
  let failed = $state(false);
  let mounted = $state.raw<LessonVideoElement | null>(null);
  let isFollowUpOpen = $state(false);

  const host = findBlockViewHost();
  const lesson = $derived(host?.lesson);

  const media = $derived(lessonVideoBlockMedia(block.data as unknown as Record<string, unknown>));
  const playbackToken = $derived(media.playback?.token ?? '');
  const playerOrigin = $derived(media.playerOrigin ?? '');

  /** The element rebuilds on an attribute write, so only a real change is sent to it. */
  function setAttributeValue(element: LessonVideoElement, name: string, value: string) {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }

  /**
   * The player is mounted once and kept for as long as the block stays on the page: the lesson
   * re-renders on scroll and on every refresh of its blocks, and replacing the element there
   * would stop a video that is playing and ask the service for playback again.
   */
  $effect(() => {
    const token = playbackToken;
    const origin = playerOrigin;
    const frame = container;

    if (!frame || !token || !origin) return;

    let cancelled = false;

    void (async () => {
      try {
        await loadLessonVideoPlayer(origin);
        await tick();

        if (cancelled || !frame) return;

        const element =
          mounted && frame.contains(mounted)
            ? mounted
            : (document.createElement(LESSON_VIDEO_ELEMENT_TAG) as LessonVideoElement);

        element.setAttribute('board-only', '');
        setAttributeValue(element, 'theme', media.theme ?? 'chalkboard');
        setAttributeValue(element, 'voice', media.voice === false ? 'browser' : 'cloud');
        setAttributeValue(element, 'token', token);

        if (element !== mounted) {
          mounted = element;
          frame.replaceChildren(element);
        }
        failed = false;
      } catch {
        if (!cancelled) failed = true;
      }
    })();

    return () => {
      cancelled = true;
    };
  });
</script>

{#if media.playback}
  <div class="ui:border-border ui:bg-card overflow-hidden rounded-xl border" class:hidden={isFollowUpOpen}>
    <div bind:this={container} {@attach keepClearOfAskAi} class="w-full"></div>
  </div>
  {#if IS_DIG_DEEPER_ENABLED && IS_AI_ENABLED && lesson && mounted}
    <DigDeeper
      courseId={lesson.courseId}
      lessonId={lesson.lessonId}
      hasComments={lesson.hasComments}
      assetId={block.data.assetId}
      language={block.data.language}
      theme={media.theme ?? 'chalkboard'}
      element={mounted}
      bind:isFollowUpOpen
    />
  {/if}
  {#if media.status === 'draft'}
    <p class="ui:text-muted-foreground mt-2 text-sm">{$t('lesson_video.block.draft')}</p>
  {/if}
  {#if failed}
    <p class="ui:text-muted-foreground mt-2 text-sm">{$t('lesson_video.state.player_failed')}</p>
  {/if}
{:else}
  <div class="ui:border-border ui:bg-muted/40 ui:text-muted-foreground rounded-xl border border-dashed p-6 text-sm">
    {$t(media.status === 'published' ? 'lesson_video.state.player_failed' : 'lesson_video.block.unpublished')}
  </div>
{/if}

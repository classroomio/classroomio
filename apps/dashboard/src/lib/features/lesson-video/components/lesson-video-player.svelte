<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Volume2 from '@lucide/svelte/icons/volume-2';
  import VolumeX from '@lucide/svelte/icons/volume-x';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { LessonVideoApi } from '../api/lesson-video.svelte';
  import { LESSON_VIDEO_THEMES, type LessonVideoTheme } from '../utils/types';

  interface Props {
    courseId: string;
    lessonId: string;
    language: string;
    /** Generate more slowly on purpose: asked again even when a stored script exists. */
    force?: boolean;
  }

  let { courseId, lessonId, language, force = false }: Props = $props();

  const api = new LessonVideoApi();

  let svg: SVGSVGElement | undefined = $state();
  let phase = $state<'idle' | 'buffering' | 'playing' | 'paused' | 'ended'>('idle');
  let time = $state(0);
  let duration = $state(0);
  let done = $state(false);
  let theme = $state<LessonVideoTheme>('chalk');
  let videoVoice = $state(true);
  let caption = $state<{ text: string; words: { w: string; cs: number; ce: number }[]; index: number }>({
    text: '',
    words: [],
    index: -1
  });
  let failure = $state('');
  let engine: import('../player/engine.js').LessonVideoEngine | undefined;
  let abort: AbortController | undefined;

  const format = (seconds: number) => {
    const safe = Math.max(0, seconds);

    return `${Math.floor(safe / 60)}:${String(Math.floor(safe % 60)).padStart(2, '0')}`;
  };

  onMount(async () => {
    await tick();
    if (!svg) return;

    const { LessonVideoEngine } = await import('../player/engine.js');

    engine = new LessonVideoEngine({
      svg,
      theme,
      onState: (state: {
        phase: typeof phase;
        time: number;
        duration: number;
        done: boolean;
        caption: typeof caption;
      }) => {
        phase = state.phase;
        time = state.time;
        duration = state.duration;
        done = state.done;
        caption = state.caption;
      }
    });

    await start();
  });

  onDestroy(() => {
    abort?.abort();
    engine?.destroy();
  });

  async function start() {
    if (!engine) return;

    failure = '';
    videoVoice = true;
    engine.begin();
    abort?.abort();
    abort = new AbortController();

    try {
      await api.streamExplainVideo(
        courseId,
        lessonId,
        { language, force },
        {
          onLine: (line) => engine?.ingestLine(line),
          onClip: (clip) => engine?.addClip(clip),
          onDone: () => engine?.finish(),
          onError: (message) => {
            failure = message;
            snackbar.error(message);
          }
        },
        abort.signal
      );
    } catch (error) {
      if (abort?.signal.aborted) return;

      failure = error instanceof Error ? error.message : 'Could not build the video';
      snackbar.error(failure);
    }
  }

  function togglePlayback() {
    engine?.toggle();
  }

  function restart() {
    engine?.seek(0);
    engine?.play();
  }

  function changeTheme(next: LessonVideoTheme) {
    theme = next;
    engine?.setTheme(next);
  }

  function toggleVoice() {
    const audioAvailable = engine?.clips?.size > 0;
    videoVoice = !videoVoice;
    engine?.setVoice(audioAvailable && videoVoice ? 'audio' : 'speech');
  }

  function seekTo(event: Event) {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    engine?.seek((value / 1000) * duration);
  }

  const progress = $derived(duration > 0 ? Math.min(1000, (time / duration) * 1000) : 0);
  const showSpinner = $derived(phase === 'buffering' && !failure);

  const captionSegments = $derived.by(() => {
    if (!caption.text) return [];

    const segments: { key: string; text: string; state: string }[] = [];
    let cursor = 0;

    caption.words.forEach((word, index) => {
      if (word.cs > cursor) {
        segments.push({ key: `gap-${index}`, text: caption.text.slice(cursor, word.cs), state: '' });
      }

      segments.push({
        key: `word-${index}`,
        text: caption.text.slice(word.cs, word.ce),
        state: index < caption.index ? 'text-white' : index === caption.index ? 'text-yellow-300' : ''
      });
      cursor = word.ce;
    });

    if (cursor < caption.text.length) {
      segments.push({ key: 'tail', text: caption.text.slice(cursor), state: '' });
    }

    return segments;
  });
</script>

<div class="flex w-full flex-col gap-3">
  <div class="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
    <svg bind:this={svg} class="h-full w-full" role="img" aria-label={$t('lesson_video.board_label')}></svg>

    {#if showSpinner}
      <div class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30 text-white">
        <div class="flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm">
          <Spinner class="size-4" />
          <span>{time > 0 ? $t('lesson_video.buffering') : $t('lesson_video.starting')}</span>
        </div>
      </div>
    {/if}

    {#if failure}
      <div
        class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 px-6 text-center text-white"
      >
        <p class="text-sm">{failure}</p>
        <Button variant="secondary" size="sm" onclick={start}>{$t('lesson_video.retry')}</Button>
      </div>
    {/if}

    {#if caption.text && videoVoice}
      <div class="pointer-events-none absolute inset-x-4 bottom-4 text-center">
        <span class="inline rounded-md bg-black/70 px-2 py-1 text-[13px] leading-relaxed text-white/60">
          {#each captionSegments as segment (segment.key)}<span class={segment.state}>{segment.text}</span>{/each}
        </span>
      </div>
    {/if}
  </div>

  <div class="flex flex-wrap items-center gap-2">
    <Button variant="outline" size="icon" onclick={togglePlayback} disabled={!engine}>
      {#if phase === 'playing'}
        <Pause class="size-4" />
      {:else}
        <Play class="size-4" />
      {/if}
      <span class="sr-only">{$t('lesson_video.play_pause')}</span>
    </Button>

    <Button variant="outline" size="icon" onclick={restart} disabled={!engine}>
      <RotateCcw class="size-4" />
      <span class="sr-only">{$t('lesson_video.restart')}</span>
    </Button>

    <span class="text-muted-foreground min-w-24 text-xs tabular-nums">
      {format(time)} / {format(duration)}{done ? '' : '+'}
    </span>

    <input
      type="range"
      min="0"
      max="1000"
      value={progress}
      oninput={seekTo}
      class="accent-primary h-1 min-w-32 flex-1"
      aria-label={$t('lesson_video.seek')}
    />

    <Button variant="outline" size="icon" onclick={toggleVoice} title={$t('lesson_video.voice_toggle')}>
      {#if videoVoice}
        <Volume2 class="size-4" />
      {:else}
        <VolumeX class="size-4" />
      {/if}
      <span class="sr-only">{$t('lesson_video.voice_toggle')}</span>
    </Button>

    <div role="group" aria-label={$t('lesson_video.theme_group')} class="flex items-center gap-1">
      {#each LESSON_VIDEO_THEMES as option (option.key)}
        <button
          type="button"
          class={[
            'rounded-md border px-2 py-1 text-xs',
            theme === option.key ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
          ]}
          aria-pressed={theme === option.key}
          onclick={() => changeTheme(option.key)}
        >
          {option.label}
        </button>
      {/each}
    </div>
  </div>
</div>

<style>
  svg :global(.hit) {
    fill: transparent;
  }
</style>

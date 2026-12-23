<script lang="ts">
  import { tick } from 'svelte';
  import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
  import type { TLessonVideoLanguage } from '@cio/utils/validation/lesson-video';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { DigDeeperApi } from '../../api/dig-deeper.svelte';
  import type { DigDeeperProps, DigDeeperQuestion, LessonVideoMoment } from '../../utils/dig-deeper-types';
  import DigDeeperPanel from './dig-deeper-panel.svelte';
  import FollowUpList from './follow-up-list.svelte';
  import FollowUpPlayer from './follow-up-player.svelte';

  let {
    courseId,
    lessonId,
    language,
    theme,
    element,
    hasComments,
    isFollowUpOpen = $bindable(false)
  }: DigDeeperProps = $props();

  const START: LessonVideoMoment = {
    timeMs: 0,
    sceneIndex: 0,
    sceneTitle: '',
    segmentIndex: 0,
    sentence: '',
    ended: false
  };

  const api = $derived(new DigDeeperApi({ courseId, lessonId }, language as TLessonVideoLanguage));
  const canAsk = $derived(api.state?.canAsk ?? false);

  let isPanelOpen = $state(false);
  let moment = $state(START);

  $effect(() => {
    void api.load();
  });

  $effect(() => {
    const words: Record<string, string> = {
      'dig-deeper': $t('lesson_video.dig_deeper.title'),
      'dig-deeper-prompt': $t('lesson_video.dig_deeper.end_prompt'),
      'dig-deeper-replay': $t('lesson_video.dig_deeper.watch_again')
    };
    if (!canAsk) return;

    for (const [name, value] of Object.entries(words)) element.setAttribute(name, value);

    return () => {
      for (const name of Object.keys(words)) element.removeAttribute(name);
    };
  });

  $effect(() => {
    const player = element;
    const openAtMoment = (event: Event) => {
      moment = (event as CustomEvent<LessonVideoMoment>).detail;
      api.startOver();
      isPanelOpen = true;
      void api.loadSuggestions();
    };

    player.addEventListener('cio-dig-deeper', openAtMoment);

    return () => player.removeEventListener('cio-dig-deeper', openAtMoment);
  });

  $effect(() => {
    isFollowUpOpen = api.opened !== null;
  });

  function readAnswer(question: DigDeeperQuestion) {
    moment = { ...START, sceneIndex: question.sceneIndex, timeMs: question.positionMs };
    api.show(question);
    isPanelOpen = true;
    if (canAsk) void api.loadSuggestions();
  }

  async function openFollowUp(question: DigDeeperQuestion) {
    const isCurrent = await api.openFollowUp(question);
    if (isCurrent) isPanelOpen = api.opened === null;
  }

  /** Waits until the lesson video above has made room, so the page does not move away again. */
  function showWhole(section: HTMLElement) {
    void tick().then(() => section.scrollIntoView({ block: 'start' }));
  }

  function backToLesson() {
    isPanelOpen = false;
    api.closeFollowUp();
    if (!moment.ended) element.play?.();
  }
</script>

{#if api.opened}
  {#key api.opened}
    <section
      use:showWhole
      class="ui:overflow-hidden ui:rounded-xl ui:border ui:border-border ui:bg-card scroll-mt-32"
      aria-label={$t('lesson_video.dig_deeper.follow_up')}
    >
      <div class="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-3 ui:p-3">
        <div class="ui:min-w-0">
          <p class="ui:font-medium ui:break-words">{api.opened.title}</p>
          {#if api.opened.isChecked}
            <Badge variant="success" class="ui:mt-1">{$t('lesson_video.dig_deeper.checked')}</Badge>
          {:else}
            <p class="ui:text-sm ui:text-muted-foreground">{$t('lesson_video.dig_deeper.ai_label')}</p>
          {/if}
        </div>
        <Button variant="outline" size="sm" onclick={backToLesson}>
          <ArrowLeftIcon class="size-4" />
          {$t('lesson_video.dig_deeper.back')}
        </Button>
      </div>
      <FollowUpPlayer media={api.opened} {theme} autoplay />
    </section>
  {/key}
{/if}

{#if api.state}
  <FollowUpList
    questions={api.state.questions}
    added={api.state.added}
    openingId={api.openingId}
    onRead={readAnswer}
    onPlay={openFollowUp}
    onPlayAdded={(followUp) => api.openAdded(followUp)}
  />

  <DigDeeperPanel {api} {moment} {hasComments} bind:open={isPanelOpen} onExplain={openFollowUp} onBack={backToLesson} />
{/if}

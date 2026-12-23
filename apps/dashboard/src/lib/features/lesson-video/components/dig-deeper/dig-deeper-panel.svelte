<script lang="ts">
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import InfoIcon from '@lucide/svelte/icons/info';
  import PlayIcon from '@lucide/svelte/icons/play';
  import SendIcon from '@lucide/svelte/icons/send';
  import {
    LESSON_VIDEO_QUESTION_MAX_LENGTH,
    LESSON_VIDEO_QUESTION_MIN_LENGTH
  } from '@cio/utils/validation/lesson-video';
  import * as Alert from '@cio/ui/base/alert';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import * as Sheet from '@cio/ui/base/sheet';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Spinner } from '@cio/ui/base/spinner';
  import { Textarea } from '@cio/ui/base/textarea';
  import { locale, t } from '$lib/utils/functions/translations';
  import type { DigDeeperApi } from '../../api/dig-deeper.svelte';
  import type { DigDeeperQuestion, LessonVideoMoment } from '../../utils/dig-deeper-types';
  import { formatVideoTime, getVideoOffer, pickSuggestions } from '../../utils/dig-deeper-utils';
  import LessonQuote from './lesson-quote.svelte';

  interface Props {
    api: DigDeeperApi;
    moment: LessonVideoMoment;
    hasComments: boolean;
    open: boolean;
    onExplain: (question: DigDeeperQuestion) => void;
    onBack: () => void;
  }

  let { api, moment, hasComments, open = $bindable(), onExplain, onBack }: Props = $props();

  let draft = $state('');
  let isDraftMissing = $state(false);

  const left = $derived(api.state?.left);
  const canAsk = $derived(api.state?.canAsk ?? false);
  const suggested = $derived(pickSuggestions(api.suggestions ?? [], moment.sceneIndex, api.state?.questions ?? []));
  const resetDate = $derived(
    left
      ? new Intl.DateTimeFormat($locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
          new Date(left.resetsAt)
        )
      : ''
  );
  const question = $derived(api.current?.question ?? api.pending);
  const videoOffer = $derived(
    api.current ? getVideoOffer(api.current, { canAsk, videosLeft: left?.videos ?? 0 }) : 'none'
  );
  const isLimitReached = $derived(api.failure === 'limit' || api.failure === 'unanswered_limit');
  const showsForm = $derived(
    canAsk && !isLimitReached && (api.step === 'ask' || (api.step === 'answer' && api.current?.outcome !== 'answered'))
  );

  async function submit() {
    const text = draft.trim();
    isDraftMissing = text.length < LESSON_VIDEO_QUESTION_MIN_LENGTH || !/[\p{L}\p{N}]/u.test(text);
    if (isDraftMissing) return;

    await api.ask(text, moment);
    if (!api.failure) draft = '';
  }

  function submitOnEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;

    event.preventDefault();
    void submit();
  }
</script>

<Sheet.Root bind:open>
  <Sheet.Content class="ui:w-full ui:gap-0 ui:sm:max-w-md">
    <Sheet.Header class="ui:border-b ui:border-border">
      <Sheet.Title>{$t('lesson_video.dig_deeper.title')}</Sheet.Title>
      <Sheet.Description>
        {moment.sceneTitle
          ? $t('lesson_video.dig_deeper.scene', { number: moment.sceneIndex + 1, title: moment.sceneTitle })
          : $t('lesson_video.dig_deeper.scene_number', { number: moment.sceneIndex + 1 })}
      </Sheet.Description>
    </Sheet.Header>

    <div class="ui:flex ui:flex-1 ui:flex-col ui:gap-4 ui:overflow-y-auto ui:p-4" aria-live="polite">
      {#if question}
        <p class="ui:w-fit ui:max-w-full ui:rounded-lg ui:bg-muted ui:px-3 ui:py-2 ui:font-medium ui:break-words">
          {question}
        </p>
      {/if}

      {#if api.step === 'looking'}
        <p class="ui:flex ui:items-center ui:gap-2 ui:text-sm ui:text-muted-foreground">
          <Spinner />
          {$t('lesson_video.dig_deeper.looking')}
        </p>
      {:else if api.current?.outcome === 'answered'}
        <p>{api.current.answer}</p>
        {#if api.current.isPartial}
          <p class="ui:text-sm ui:text-muted-foreground">{$t('lesson_video.dig_deeper.partial')}</p>
        {/if}
        {#if api.current.quote}
          <LessonQuote quote={api.current.quote} />
        {/if}
        <p class="ui:flex ui:items-center ui:gap-2 ui:text-sm ui:text-muted-foreground">
          <InfoIcon class="size-4 shrink-0" />
          {$t('lesson_video.dig_deeper.ai_label')}
        </p>
      {:else if api.current}
        <Alert.Root>
          <InfoIcon />
          <Alert.Title>{$t(`lesson_video.dig_deeper.${api.current.outcome}.title`)}</Alert.Title>
          <Alert.Description>
            <p>{$t(`lesson_video.dig_deeper.${api.current.outcome}.description`)}</p>
            {#if hasComments && api.current.outcome === 'not_in_lesson'}
              <p>{$t('lesson_video.dig_deeper.not_in_lesson.ask_teacher')}</p>
            {/if}
          </Alert.Description>
        </Alert.Root>
      {/if}

      {#if api.failure}
        <Alert.Root variant={isLimitReached ? 'default' : 'destructive'}>
          <InfoIcon />
          <Alert.Description>
            {$t(`lesson_video.dig_deeper.failure.${api.failure}`, { date: resetDate })}
          </Alert.Description>
        </Alert.Root>
      {/if}

      {#if api.step === 'drawing'}
        <div class="ui:flex ui:items-center ui:gap-3 ui:rounded-lg ui:border ui:border-border ui:p-3">
          <Spinner />
          <div>
            <p class="ui:font-medium">{$t('lesson_video.dig_deeper.drawing')}</p>
            <p class="ui:text-sm ui:text-muted-foreground">{$t('lesson_video.dig_deeper.drawing_note')}</p>
          </div>
        </div>
      {:else if api.current?.outcome === 'answered'}
        <div class="ui:flex ui:flex-wrap ui:gap-2">
          {#if videoOffer === 'offered'}
            <Button onclick={() => api.current && onExplain(api.current)}>
              <PlayIcon class="size-4" />
              {$t('lesson_video.dig_deeper.explain')}
            </Button>
          {/if}
          {#if canAsk}
            <Button variant="outline" onclick={() => api.startOver()}>
              {$t('lesson_video.dig_deeper.ask_another')}
            </Button>
          {/if}
        </div>
        {#if videoOffer === 'used_up' && left}
          <p class="ui:text-sm ui:text-muted-foreground">
            {$t('lesson_video.dig_deeper.no_videos_left', { limit: left.videoLimit, date: resetDate })}
          </p>
        {/if}
      {/if}

      {#if showsForm}
        {#if !api.suggestions}
          <div class="ui:flex ui:flex-col ui:gap-2">
            <Skeleton class="ui:h-10 ui:w-full" />
            <Skeleton class="ui:h-10 ui:w-full" />
          </div>
        {:else if suggested.questions.length > 0}
          <div class="ui:flex ui:flex-col ui:gap-2">
            <h3 class="ui:text-sm ui:font-medium">
              {suggested.isFromScene
                ? $t('lesson_video.dig_deeper.suggested_scene')
                : $t('lesson_video.dig_deeper.suggested_lesson')}
            </h3>
            {#each suggested.questions as suggestion (suggestion)}
              <Button
                variant="outline"
                class="ui:h-auto ui:justify-between ui:py-2 ui:text-left ui:whitespace-normal"
                onclick={() => api.ask(suggestion, moment)}
              >
                {suggestion}
                <ChevronRightIcon class="size-4 shrink-0" />
              </Button>
            {/each}
          </div>
        {/if}

        <Field.Field data-invalid={isDraftMissing}>
          <Field.Label for="dig-deeper-question">{$t('lesson_video.dig_deeper.own_question')}</Field.Label>
          <div class="ui:flex ui:items-end ui:gap-2">
            <Textarea
              id="dig-deeper-question"
              rows={2}
              maxlength={LESSON_VIDEO_QUESTION_MAX_LENGTH}
              placeholder={$t('lesson_video.dig_deeper.placeholder')}
              aria-invalid={isDraftMissing}
              bind:value={draft}
              oninput={() => (isDraftMissing = false)}
              onkeydown={submitOnEnter}
            />
            <Button size="icon" aria-label={$t('lesson_video.dig_deeper.ask')} onclick={submit}>
              <SendIcon class="size-4" />
            </Button>
          </div>
          {#if isDraftMissing}
            <Field.Error>{$t('lesson_video.dig_deeper.empty')}</Field.Error>
          {/if}
        </Field.Field>
      {/if}
    </div>

    <Sheet.Footer class="ui:border-t ui:border-border">
      <Button variant="secondary" onclick={onBack}>
        <PlayIcon class="size-4" />
        {moment.ended
          ? $t('lesson_video.dig_deeper.back')
          : $t('lesson_video.dig_deeper.back_at', { time: formatVideoTime(moment.timeMs) })}
      </Button>
      {#if canAsk && left}
        <p class="ui:text-center ui:text-sm ui:text-muted-foreground">
          {$t('lesson_video.dig_deeper.left', { left: left.videos, limit: left.videoLimit })}
        </p>
      {/if}
    </Sheet.Footer>
  </Sheet.Content>
</Sheet.Root>

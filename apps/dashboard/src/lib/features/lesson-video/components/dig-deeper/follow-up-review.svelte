<script lang="ts">
  import { untrack } from 'svelte';
  import { LESSON_VIDEO_FOLLOW_UP_TITLE_MAX_LENGTH } from '@cio/utils/validation/lesson-video';
  import * as Alert from '@cio/ui/base/alert';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import { Spinner } from '@cio/ui/base/spinner';
  import { t } from '$lib/utils/functions/translations';
  import type { CourseDigDeeperApi } from '../../api/course-dig-deeper.svelte';
  import type { CourseQuestion } from '../../utils/dig-deeper-types';
  import { formatResetDate, lowestPlanNameWith } from '../../utils/monthly-limit';
  import FollowUpPlayer from './follow-up-player.svelte';
  import LessonQuote from './lesson-quote.svelte';

  let { api, question }: { api: CourseDigDeeperApi; question: CourseQuestion } = $props();

  let title = $state(untrack(() => question.question));

  const failureText = $derived.by(() => {
    const date = formatResetDate(api.data?.month.resetsAt ?? new Date().toISOString());

    if (api.failure === 'organization_video_limit') {
      return $t('lesson_video.dig_deeper.teacher.month.videos_used_up', { date });
    }
    if (api.failure === 'off') {
      return $t('lesson_video.dig_deeper.teacher.month.not_included', {
        plan: lowestPlanNameWith('lessonVideoAnswers')
      });
    }

    return $t('lesson_video.dig_deeper.failure.video');
  });
</script>

<Dialog.Root open onOpenChange={(isOpen) => !isOpen && api.closeReview()}>
  <Dialog.Content class="max-h-[90dvh]! overflow-y-auto sm:max-w-2xl!">
    <Dialog.Header>
      <Dialog.Title>{$t('lesson_video.dig_deeper.teacher.review_title')}</Dialog.Title>
      <Dialog.Description>{$t('lesson_video.dig_deeper.teacher.review_description')}</Dialog.Description>
    </Dialog.Header>

    {#if api.failure}
      <Alert.Root variant="destructive">
        <Alert.Description>{failureText}</Alert.Description>
      </Alert.Root>
    {:else if api.review}
      <div class="ui:border-border overflow-hidden rounded-xl border">
        <FollowUpPlayer media={api.review} />
      </div>
      {#if api.review.quote}
        <LessonQuote quote={api.review.quote} />
      {/if}
      <Field.Field data-invalid={Boolean(api.errors.title)}>
        <Field.Label for="follow-up-title">{$t('lesson_video.dig_deeper.teacher.title_label')}</Field.Label>
        <Input
          id="follow-up-title"
          maxlength={LESSON_VIDEO_FOLLOW_UP_TITLE_MAX_LENGTH}
          aria-invalid={Boolean(api.errors.title)}
          bind:value={title}
        />
        <Field.Description>{$t('lesson_video.dig_deeper.teacher.title_hint')}</Field.Description>
        {#if api.errors.title}
          <Field.Error>{$t(api.errors.title)}</Field.Error>
        {/if}
      </Field.Field>
    {:else}
      <p class="ui:text-muted-foreground flex items-center gap-2 py-8 text-sm">
        <Spinner />
        {$t('lesson_video.dig_deeper.drawing')}
        {$t('lesson_video.dig_deeper.drawing_note')}
      </p>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" onclick={() => api.closeReview()}>{$t('lesson_video.action.cancel')}</Button>
      <Button disabled={!api.review} loading={api.isSaving} onclick={() => api.addToLesson(title)}>
        {$t('lesson_video.dig_deeper.teacher.add')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

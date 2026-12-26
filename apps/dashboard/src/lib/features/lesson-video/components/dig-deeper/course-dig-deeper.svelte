<script lang="ts">
  import PlayIcon from '@lucide/svelte/icons/play';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Empty from '@cio/ui/base/empty';
  import * as Field from '@cio/ui/base/field';
  import * as Item from '@cio/ui/base/item';
  import { Label } from '@cio/ui/base/label';
  import { Switch } from '@cio/ui/base/switch';
  import * as Tabs from '@cio/ui/base/tabs';
  import { t } from '$lib/utils/functions/translations';
  import { CourseDigDeeperApi } from '../../api/course-dig-deeper.svelte';
  import FollowUpReview from './follow-up-review.svelte';

  let { courseId }: { courseId: string } = $props();

  const api = $derived(new CourseDigDeeperApi(courseId));
  const questions = $derived(api.data?.questions ?? []);
  const unanswered = $derived(questions.filter(({ outcome }) => outcome === 'not_in_lesson'));

  let filter = $state('all');

  const shown = $derived(filter === 'all' ? questions : unanswered);

  $effect(() => {
    void api.load();
  });
</script>

{#if api.data}
  <Field.Separator />
  <Field.Set>
    <Field.Legend>{$t('lesson_video.dig_deeper.title')}</Field.Legend>
    <Field.Description>{$t('lesson_video.dig_deeper.teacher.description')}</Field.Description>

    <Field.Field orientation="horizontal">
      <Switch
        id="dig-deeper-enabled"
        checked={api.data.enabled}
        disabled={api.isSaving}
        onCheckedChange={(enabled) => api.setEnabled(enabled)}
      />
      <Label for="dig-deeper-enabled">{$t('lesson_video.dig_deeper.teacher.switch')}</Label>
    </Field.Field>
    {#if !api.data.enabled && questions.length > 0}
      <Field.Description>{$t('lesson_video.dig_deeper.teacher.off_note')}</Field.Description>
    {/if}
  </Field.Set>

  {#if api.data.enabled || questions.length > 0}
    <Field.Set>
      <Field.Legend variant="label">{$t('lesson_video.dig_deeper.teacher.asked')}</Field.Legend>
      <Field.Description>{$t('lesson_video.dig_deeper.teacher.asked_description')}</Field.Description>

      {#if questions.length === 0}
        <Empty.Root class="ui:border ui:border-dashed">
          <Empty.Header>
            <Empty.Title>{$t('lesson_video.dig_deeper.teacher.none')}</Empty.Title>
          </Empty.Header>
        </Empty.Root>
      {:else}
        <Tabs.Root bind:value={filter}>
          <Tabs.List>
            <Tabs.Trigger value="all">
              {$t('lesson_video.dig_deeper.teacher.all', { count: questions.length })}
            </Tabs.Trigger>
            <Tabs.Trigger value="unanswered">
              {$t('lesson_video.dig_deeper.teacher.no_answer_count', { count: unanswered.length })}
            </Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>
        <Item.Group class="ui:gap-2">
          {#each shown as question (question.id)}
            <Item.Root variant="outline" size="sm" class="ui:cursor-default">
              <Item.Content class="ui:min-w-0">
                <Item.Title class="ui:break-words">{question.question}</Item.Title>
                <Item.Description>
                  {$t('lesson_video.dig_deeper.teacher.where', {
                    lesson: question.lessonTitle,
                    scene: question.sceneIndex + 1,
                    count: question.students
                  })}
                </Item.Description>
              </Item.Content>
              <Item.Actions class="ui:flex-wrap">
                {#if question.outcome === 'not_in_lesson'}
                  <Badge variant="outline">{$t('lesson_video.dig_deeper.teacher.no_answer')}</Badge>
                {:else if question.isAdded && question.followUpId}
                  {@const followUpId = question.followUpId}
                  <Badge variant="success">{$t('lesson_video.dig_deeper.teacher.in_lesson')}</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={api.isSaving}
                    onclick={() => api.removeFromLesson(followUpId)}
                  >
                    {$t('lesson_video.dig_deeper.teacher.remove')}
                  </Button>
                {:else if question.followUpId || question.canExplain}
                  <Button variant="outline" size="sm" onclick={() => api.openReview(question)}>
                    <PlayIcon class="size-4" />
                    {$t('lesson_video.dig_deeper.teacher.review')}
                  </Button>
                {/if}
              </Item.Actions>
            </Item.Root>
          {/each}
        </Item.Group>
      {/if}
    </Field.Set>
  {/if}

  {#if api.reviewed}
    {#key api.reviewed.id}
      <FollowUpReview {api} question={api.reviewed} />
    {/key}
  {/if}
{/if}

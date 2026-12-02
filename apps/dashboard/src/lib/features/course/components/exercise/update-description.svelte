<script lang="ts">
  import { hasSections, questionnaire } from './store';
  import { SafeHtmlContent } from '@cio/ui/custom/safe-html-content';
  import { t } from '$lib/utils/functions/translations';

  import { InputField } from '@cio/ui/custom/input-field';
  import { TextEditor } from '$features/ui';
  import { QuestionContainer } from '$features/course/components';
  import { Button } from '@cio/ui/base/button';
  import { HoverableItem, MaximizeIcon } from '@cio/ui/custom/moving-icons';
  import ScheduleByCohort from '../schedule-by-cohort.svelte';

  interface Props {
    preview: boolean;
    exerciseId?: string;
  }

  let { preview, exerciseId = '' }: Props = $props();

  let isDescriptionExpanded = $state(false);

  function getTotalPossibleGrade(questions: { points: number | string }[]) {
    return questions.reduce((acc, question) => {
      acc += typeof question.points === 'string' ? parseFloat(question.points) : question.points;
      return acc;
    }, 0);
  }

  const activeExerciseSectionsCount = $derived(
    [...($questionnaire.sections ?? [])].filter((section) => !section.deletedAt).length
  );
  const showSectionsInPreviewSummary = $derived(hasSections($questionnaire.sections ?? []));
</script>

<div class="mb-5 {!preview ? 'px-6' : 'px-2'}">
  <QuestionContainer isTitle={true} class="mb-6">
    {#if preview}
      <h2 class="my-1">{$questionnaire.title}</h2>
      <div class="flex items-center">
        <p class="mx-2 dark:text-white">
          <strong>{$questionnaire.questions.length}</strong>
          {$t('course.navItem.lessons.exercises.all_exercises.view_mode.questions')}
        </p>
        |
        {#if showSectionsInPreviewSummary}
          <p class="mx-2 dark:text-white">
            <strong>{activeExerciseSectionsCount}</strong>
            {$t('course.navItem.lessons.exercises.all_exercises.view_mode.sections')}
          </p>
          |
        {/if}
        <p class="mx-2 dark:text-white">
          <strong>{getTotalPossibleGrade($questionnaire.questions)}</strong>
          {$t('course.navItem.lessons.exercises.all_exercises.view_mode.points')}.
        </p>
        |
        <p class="mx-2 dark:text-white">
          {$t('course.navItem.lessons.exercises.all_exercises.view_mode.all')}
        </p>
        {#if $questionnaire.dueBy}
          |
          <p class="mx-2 dark:text-white">
            <strong>{$t('course.navItem.lessons.exercises.all_exercises.view_mode.due')}:</strong>
            {new Date($questionnaire.dueBy).toLocaleString()}
          </p>
        {/if}
      </div>

      <article class="preview prose prose-sm sm:prose mt-3 p-2">
        <SafeHtmlContent
          content={$questionnaire.description || $t('course.navItem.lessons.exercises.all_exercises.description.no')}
        />
      </article>
    {:else}
      <InputField
        placeholder={$t('course.navItem.lessons.exercises.all_exercises.description.title')}
        bind:value={$questionnaire.title}
        className="mb-2"
        onInput={() => ($questionnaire.isTitleDirty = true)}
      />
      <InputField
        label={$t('course.navItem.lessons.exercises.all_exercises.view_mode.due')}
        type="datetime-local"
        className="w-fit"
        value={$questionnaire.dueBy ?? ''}
        onChange={(e) => {
          $questionnaire.dueBy = e.currentTarget.value;
          $questionnaire.isDueByDirty = true;
        }}
      />

      <div class="mt-4 max-w-xl">
        <ScheduleByCohort itemType="exercise" itemId={exerciseId} />
      </div>

      <div class="mt-3">
        <div class="mb-1 flex items-center justify-between gap-2">
          <p>{$t('course.navItem.lessons.exercises.all_exercises.description.heading')}</p>
          <HoverableItem>
            {#snippet children(isHovered)}
              <Button type="button" variant="outline" size="sm" onclick={() => (isDescriptionExpanded = true)}>
                <MaximizeIcon {isHovered} size={16} ariaHidden />
                {$t('course.navItem.lessons.exercises.all_exercises.description.expand')}
              </Button>
            {/snippet}
          </HoverableItem>
        </div>

        <TextEditor
          content={$questionnaire.description || ''}
          onChange={(html) => {
            $questionnaire.isDescriptionDirty = true;
            $questionnaire.description = html;
          }}
          editorClass="max-h-[100px]"
          placeholder={$t('course.navItem.lessons.exercises.all_exercises.description.describe')}
          expandable
          bind:expanded={isDescriptionExpanded}
          expandedTitle={$questionnaire.title}
          expandedDescription={$t('course.navItem.lessons.exercises.all_exercises.description.heading')}
        />
      </div>
    {/if}
  </QuestionContainer>
</div>

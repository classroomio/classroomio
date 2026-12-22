<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import * as Select from '@cio/ui/base/select';
  import { Button } from '@cio/ui/base/button';
  import { Label } from '@cio/ui/base/label';
  import { NumberField } from '@cio/ui/custom/number-field';
  import {
    LEARNING_PATH_REQUIREMENT_KINDS,
    requirementNeedsExercise,
    requirementNeedsProgress
  } from '@cio/utils/functions/learning-path-course-rules';
  import { t } from '$lib/utils/functions/translations';
  import { pathCoursesApi } from '../../api';
  import type { CourseExerciseOption, LearningPathCourseItem, PathCourseRequirementKind } from '../../utils/types';

  interface Props {
    pathId: string;
    course: LearningPathCourseItem;
    onClose: () => void;
  }

  let { pathId, course, onClose }: Props = $props();

  const initial = untrack(() => course.requirement);

  let open = $state(true);
  let kind = $state<PathCourseRequirementKind>(initial.kind);
  let minProgressPercent = $state<number | null>(initial.minProgressPercent ?? 80);
  let exerciseId = $state<string>(initial.exerciseId ?? '');
  let passThreshold = $state<number | null>(initial.passThreshold ?? null);
  let exercises = $state<CourseExerciseOption[] | null>(null);
  let isSaving = $state(false);

  const needsProgress = $derived(requirementNeedsProgress(kind));
  const needsExercise = $derived(requirementNeedsExercise(kind));
  const selectedExerciseTitle = $derived(
    exercises?.find((exercise) => exercise.id === exerciseId)?.title ??
      $t('learningPath.course_settings.requirement.exercise_placeholder')
  );
  const canSave = $derived((!needsProgress || minProgressPercent !== null) && (!needsExercise || Boolean(exerciseId)));

  onMount(async () => {
    exercises = await pathCoursesApi.listCourseExercises(pathId, course.courseId);
  });

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      onClose();
    }
  }

  async function handleSave() {
    isSaving = true;
    const saved = await pathCoursesApi.updateCourseSettings(pathId, course.courseId, {
      requirement: {
        kind,
        ...(needsProgress && minProgressPercent !== null ? { minProgressPercent } : {}),
        ...(needsExercise && exerciseId ? { exerciseId } : {}),
        ...(needsExercise && passThreshold !== null ? { passThreshold } : {})
      }
    });
    isSaving = false;

    if (saved) {
      handleOpenChange(false);
    }
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{$t('learningPath.course_settings.requirement.title')}</Dialog.Title>
      <Dialog.Description>
        {$t('learningPath.course_settings.requirement.description', { course: course.title })}
      </Dialog.Description>
    </Dialog.Header>

    <RadioGroup.Root
      value={kind}
      onValueChange={(value) => (kind = value as PathCourseRequirementKind)}
      class="grid gap-3"
    >
      {#each LEARNING_PATH_REQUIREMENT_KINDS as option (option)}
        <Label class="flex items-start gap-3 font-normal" for={`path-requirement-${option}`}>
          <RadioGroup.Item id={`path-requirement-${option}`} value={option} class="mt-1" />
          <span>
            <span class="block text-sm font-medium"
              >{$t(`learningPath.course_settings.requirement.kind.${option}`)}</span
            >
            <span class="ui:text-muted-foreground block text-sm">
              {$t(`learningPath.course_settings.requirement.kind_description.${option}`)}
            </span>
          </span>
        </Label>
      {/each}
    </RadioGroup.Root>

    {#if needsProgress}
      <NumberField
        label={$t('learningPath.course_settings.requirement.min_progress')}
        bind:value={minProgressPercent}
        min={1}
        max={100}
        integer
        isRequired
        errorMessage={pathCoursesApi.errors['requirement.minProgressPercent']}
      />
    {/if}

    {#if needsExercise}
      <div class="flex flex-col gap-2">
        <Label>{$t('learningPath.course_settings.requirement.exercise')}</Label>
        {#if exercises && exercises.length === 0}
          <p class="ui:text-muted-foreground text-sm">{$t('learningPath.course_settings.requirement.no_exercises')}</p>
        {:else}
          <Select.Root type="single" bind:value={exerciseId} disabled={!exercises}>
            <Select.Trigger>{selectedExerciseTitle}</Select.Trigger>
            <Select.Content style="z-index: 500 !important">
              {#each exercises ?? [] as exercise (exercise.id)}
                <Select.Item value={exercise.id}>{exercise.title}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        {/if}
        {#if pathCoursesApi.errors['requirement.exerciseId']}
          <p class="ui:text-destructive text-sm">{$t(pathCoursesApi.errors['requirement.exerciseId'])}</p>
        {/if}
      </div>

      <NumberField
        label={$t('learningPath.course_settings.requirement.pass_threshold')}
        helperMessage={$t('learningPath.course_settings.requirement.pass_threshold_helper')}
        bind:value={passThreshold}
        min={1}
        max={100}
        integer
        allowEmpty
      />
    {/if}

    {#if pathCoursesApi.errors.general}
      <p class="ui:text-destructive text-sm">{$t(pathCoursesApi.errors.general)}</p>
    {/if}

    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={() => handleOpenChange(false)}>
        {$t('learningPath.course_settings.cancel')}
      </Button>
      <Button size="sm" onclick={handleSave} loading={isSaving} disabled={!canSave || isSaving}>
        {$t('learningPath.course_settings.save')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

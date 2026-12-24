<script lang="ts">
  import { untrack } from 'svelte';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import { Button } from '@cio/ui/base/button';
  import { Label } from '@cio/ui/base/label';
  import { InputField } from '@cio/ui/custom/input-field';
  import { NumberField } from '@cio/ui/custom/number-field';
  import { LEARNING_PATH_DUE_KINDS } from '@cio/utils/functions/learning-path-course-rules';
  import { t } from '$lib/utils/functions/translations';
  import { pathCoursesApi } from '../../api';
  import { toDateInputValue, fromDateInputValue } from '../../utils/path-course-settings';
  import type { LearningPathCourseItem, PathCourseDueKind } from '../../utils/types';

  interface Props {
    pathId: string;
    course: LearningPathCourseItem;
    sequentialUnlock: boolean;
    onClose: () => void;
  }

  let { pathId, course, sequentialUnlock, onClose }: Props = $props();

  const initial = untrack(() => course);
  const kindOrder = untrack(() =>
    sequentialUnlock
      ? (['none', 'relative_to_unlock', 'relative_to_enrolment', 'absolute'] as const)
      : LEARNING_PATH_DUE_KINDS
  );

  let open = $state(true);
  let dueKind = $state<PathCourseDueKind>(initial.dueKind);
  let dueDate = $state(toDateInputValue(initial.dueDate));
  let dueDays = $state<number | null>(initial.dueDays ?? 14);
  let isSaving = $state(false);

  const canSave = $derived(
    (dueKind !== 'absolute' || Boolean(dueDate)) &&
      ((dueKind !== 'relative_to_enrolment' && dueKind !== 'relative_to_unlock') || dueDays !== null)
  );

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      onClose();
    }
  }

  async function handleSave() {
    isSaving = true;
    const isRelative = dueKind === 'relative_to_enrolment' || dueKind === 'relative_to_unlock';
    const saved = await pathCoursesApi.updateCourseSettings(pathId, course.courseId, {
      dueKind,
      dueDate: dueKind === 'absolute' ? fromDateInputValue(dueDate) : null,
      dueDays: isRelative ? dueDays : null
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
      <Dialog.Title>{$t('learningPath.course_settings.due.title')}</Dialog.Title>
      <Dialog.Description>
        {$t('learningPath.course_settings.due.description', { course: course.title })}
      </Dialog.Description>
    </Dialog.Header>

    <RadioGroup.Root
      value={dueKind}
      onValueChange={(value) => (dueKind = value as PathCourseDueKind)}
      class="grid gap-3"
    >
      {#each kindOrder as option (option)}
        <Label class="flex items-start gap-3 font-normal" for={`path-due-${option}`}>
          <RadioGroup.Item id={`path-due-${option}`} value={option} class="mt-1" />
          <span class="block text-sm font-medium">{$t(`learningPath.course_settings.due.kind.${option}`)}</span>
        </Label>
      {/each}
    </RadioGroup.Root>

    {#if dueKind === 'absolute'}
      <InputField
        type="date"
        name="path-course-due-date"
        label={$t('learningPath.course_settings.due.date')}
        bind:value={dueDate}
        isRequired
        errorMessage={pathCoursesApi.errors.dueDate}
      />
    {/if}

    {#if dueKind === 'relative_to_enrolment' || dueKind === 'relative_to_unlock'}
      <NumberField
        label={$t('learningPath.course_settings.due.days')}
        bind:value={dueDays}
        min={1}
        max={3650}
        integer
        isRequired
        errorMessage={pathCoursesApi.errors.dueDays}
      />
    {/if}

    {#if dueKind !== 'none'}
      <p class="ui:text-muted-foreground text-sm">{$t('learningPath.course_settings.due.reminder_hint')}</p>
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

<script lang="ts">
  import * as Alert from '@cio/ui/base/alert';
  import * as Item from '@cio/ui/base/item';
  import * as Select from '@cio/ui/base/select';
  import { Switch } from '@cio/ui/base/switch';
  import { InputField } from '@cio/ui/custom/input-field';
  import { t } from '$lib/utils/functions/translations';
  import type { CourseMergeConflict, CourseMergeCopyChoice, CourseMergePlan } from '../utils/types';

  interface Props {
    plan: CourseMergePlan;
    choices: Record<string, CourseMergeCopyChoice>;
    cohorts: { id: string; name: string; status: string }[];
  }

  let { plan, choices = $bindable(), cohorts }: Props = $props();

  const NEW_COHORT = 'new';

  const courseById = $derived(new Map(plan.courses.map((course) => [course.id, course])));
  const linkedCohortIds = $derived(
    new Set(plan.courses.flatMap((course) => course.cohorts.map((link) => link.cohortId)))
  );
  const pickedCohortIds = $derived(
    new Set(Object.values(choices).flatMap((choice) => (choice.cohortId ? [choice.cohortId] : [])))
  );

  function availableCohorts(copyCourseId: string) {
    const own = choices[copyCourseId]?.cohortId;

    return cohorts.filter(
      (cohort) =>
        cohort.status !== 'ARCHIVED' &&
        !linkedCohortIds.has(cohort.id) &&
        (!pickedCohortIds.has(cohort.id) || cohort.id === own)
    );
  }

  function conflictMessage(conflict: CourseMergeConflict): string {
    if (conflict.code === 'COHORT_LINKED_TWICE') {
      return $t('course.merge.conflicts.cohort_linked_twice', { cohort: conflict.cohortName });
    }
    if (conflict.code === 'STUDENT_ALREADY_ENROLLED') {
      return $t('course.merge.conflicts.student_already_enrolled', {
        count: conflict.profileIds.length,
        course: courseById.get(conflict.courseId)?.title ?? ''
      });
    }

    return $t('course.merge.conflicts.course_not_mergeable', {
      course: courseById.get(conflict.courseId)?.title ?? ''
    });
  }

  function setCohort(copyCourseId: string, value: string) {
    choices[copyCourseId]!.cohortId = value === NEW_COHORT ? null : value;
  }
</script>

<div class="flex flex-col gap-6">
  {#if plan.conflicts.length > 0}
    <Alert.Root variant="destructive">
      <Alert.Title>{$t('course.merge.conflicts.title')}</Alert.Title>
      <Alert.Description>
        <ul class="list-disc pl-4">
          {#each plan.conflicts as conflict, index (index)}
            <li>{conflictMessage(conflict)}</li>
          {/each}
        </ul>
      </Alert.Description>
    </Alert.Root>
  {/if}

  <Item.Group class="gap-3">
    {#each plan.copies as copy (copy.courseId)}
      {@const course = courseById.get(copy.courseId)}
      {@const choice = choices[copy.courseId]}
      <Item.Root variant="outline" class="flex-col items-stretch gap-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <Item.Content>
            <Item.Title>{course?.title}</Item.Title>
            <Item.Description>
              {$t('course.merge.cohorts.students_moving', { count: course?.studentCount ?? 0 })}
              {#if course && course.cohorts.length === 1}
                · {$t('course.merge.cohorts.becomes', { cohort: course.cohorts[0]!.cohortName })}
              {:else if course && course.cohorts.length > 1}
                · {$t('course.merge.cohorts.becomes_many', { count: course.cohorts.length })}
              {/if}
            </Item.Description>
          </Item.Content>
        </div>

        {#if copy.needsCohort && choice}
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="flex flex-col gap-2">
              <span class="text-sm font-medium">{$t('course.merge.cohorts.pick_label')}</span>
              <Select.Root
                type="single"
                value={choice.cohortId ?? NEW_COHORT}
                onValueChange={(value) => setCohort(copy.courseId, value)}
              >
                <Select.Trigger class="w-full">
                  <span class="truncate">
                    {choice.cohortId
                      ? (cohorts.find((cohort) => cohort.id === choice.cohortId)?.name ?? '')
                      : $t('course.merge.cohorts.new_cohort')}
                  </span>
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value={NEW_COHORT} label={$t('course.merge.cohorts.new_cohort')} />
                  {#each availableCohorts(copy.courseId) as cohort (cohort.id)}
                    <Select.Item value={cohort.id} label={cohort.name} />
                  {/each}
                </Select.Content>
              </Select.Root>
            </div>
            {#if !choice.cohortId}
              <InputField
                label={$t('course.merge.cohorts.new_cohort_name')}
                bind:value={choices[copy.courseId]!.newCohortName}
                autoComplete={false}
              />
            {/if}
          </div>
        {:else if copy.directStudentCount > 0 && course}
          <p class="ui:text-muted-foreground text-sm">
            {copy.directStudentsTarget === 'link'
              ? $t('course.merge.cohorts.direct_to_link', { cohort: course.cohorts[0]?.cohortName ?? '' })
              : $t('course.merge.cohorts.direct_to_primary')}
          </p>
        {/if}

        {#if choice}
          {@const rosterMissing = (course?.cohorts ?? []).reduce((sum, link) => sum + link.rosterMissing, 0)}
          <label class="flex items-center gap-3">
            <Switch bind:checked={choices[copy.courseId]!.syncRoster} />
            <span class="flex flex-col">
              <span class="text-sm">{$t('course.merge.cohorts.roster_sync')}</span>
              {#if rosterMissing > 0}
                <span class="ui:text-muted-foreground text-xs">
                  {$t('course.merge.cohorts.roster_missing', { count: rosterMissing })}
                </span>
              {/if}
            </span>
          </label>
        {/if}
      </Item.Root>
    {/each}
  </Item.Group>
</div>

<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';
  import { Button } from '@cio/ui/base/button';
  import { InputField } from '@cio/ui/custom/input-field';
  import { cohortApi } from '$features/cohort/api';
  import { courseCohortsApi } from '$features/course/api';
  import { currentOrg } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { defaultCohortName, toIsoOrNull } from '$features/course/utils/run-cohort-utils';
  import type { CourseCohortLink } from '$features/course/utils/types';

  interface Props {
    courseId: string;
    courseTitle: string;
    links: CourseCohortLink[];
    onBack: () => void;
    onDone: () => void;
  }

  let { courseId, courseTitle, links, onBack, onDone }: Props = $props();

  const NEW_COHORT = 'new';
  const COURSE_SCHEDULE = 'course';

  let listedOrgId = '';
  let target = $state(NEW_COHORT);
  let name = $state(defaultCohortName(courseTitle));
  let startsAt = $state('');
  let scheduleSource = $state(links.at(-1)?.cohortId ?? COURSE_SCHEDULE);

  const linkedIds = $derived(new Set(links.map((link) => link.cohortId)));
  const existingCohorts = $derived(
    cohortApi.cohorts.filter((cohort) => cohort.status !== 'ARCHIVED' && !linkedIds.has(cohort.id))
  );
  const targetLabel = $derived(
    target === NEW_COHORT
      ? $t('courses.copy_course.run_cohort.new_cohort')
      : (existingCohorts.find((cohort) => cohort.id === target)?.name ?? '')
  );
  const scheduleLabel = $derived(
    scheduleSource === COURSE_SCHEDULE
      ? $t('courses.copy_course.run_cohort.schedule_course')
      : $t('courses.copy_course.run_cohort.schedule_from', {
          cohort: links.find((link) => link.cohortId === scheduleSource)?.cohortName ?? ''
        })
  );
  const canSubmit = $derived(target !== NEW_COHORT || name.trim().length > 0);

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || organizationId === listedOrgId) return;

    listedOrgId = organizationId;
    void cohortApi.listCohorts();
  });

  async function handleSubmit() {
    if (!canSubmit) return;

    const cohortId = await courseCohortsApi.runCohort({
      courseId,
      cohortId: target === NEW_COHORT ? null : target,
      name,
      startsAt: toIsoOrNull(startsAt),
      copyScheduleFromCohortId: scheduleSource === COURSE_SCHEDULE ? null : scheduleSource
    });
    if (!cohortId) return;

    onDone();
    await goto(resolve(`/cohorts/${cohortId}/courses`, {}));
  }
</script>

<Dialog.Header>
  <Dialog.Title>{$t('courses.copy_course.run_cohort.title')}</Dialog.Title>
  <Dialog.Description>{$t('courses.copy_course.run_cohort.description', { course: courseTitle })}</Dialog.Description>
</Dialog.Header>

<Field.Group class="py-2">
  <Field.Field>
    <Field.Label for="run-cohort-target">{$t('courses.copy_course.run_cohort.cohort_label')}</Field.Label>
    <Select.Root type="single" bind:value={target}>
      <Select.Trigger id="run-cohort-target" class="w-full" data-testid="run-cohort-target">
        <span class="truncate">{targetLabel}</span>
      </Select.Trigger>
      <Select.Content>
        <Select.Item value={NEW_COHORT} label={$t('courses.copy_course.run_cohort.new_cohort')} />
        {#if existingCohorts.length > 0}
          <Select.Separator />
          {#each existingCohorts as cohort (cohort.id)}
            <Select.Item value={cohort.id} label={cohort.name} />
          {/each}
        {/if}
      </Select.Content>
    </Select.Root>
  </Field.Field>

  {#if target === NEW_COHORT}
    <InputField
      label={$t('courses.copy_course.run_cohort.name_label')}
      bind:value={name}
      isRequired
      autoComplete={false}
      testId="run-cohort-name"
    />
  {/if}

  <InputField
    type="datetime-local"
    label={$t('courses.copy_course.run_cohort.starts_label')}
    helperMessage={$t('courses.copy_course.run_cohort.starts_hint')}
    bind:value={startsAt}
  />

  {#if links.length > 0}
    <Field.Field>
      <Field.Label for="run-cohort-schedule">{$t('courses.copy_course.run_cohort.schedule_label')}</Field.Label>
      <Select.Root type="single" bind:value={scheduleSource}>
        <Select.Trigger id="run-cohort-schedule" class="w-full">
          <span class="truncate">{scheduleLabel}</span>
        </Select.Trigger>
        <Select.Content>
          <Select.Item value={COURSE_SCHEDULE} label={$t('courses.copy_course.run_cohort.schedule_course')} />
          <Select.Separator />
          {#each links as link (link.cohortId)}
            <Select.Item
              value={link.cohortId ?? ''}
              label={$t('courses.copy_course.run_cohort.schedule_from', { cohort: link.cohortName ?? '' })}
            />
          {/each}
        </Select.Content>
      </Select.Root>
      {#if scheduleSource !== COURSE_SCHEDULE}
        <Field.Description>{$t('courses.copy_course.run_cohort.schedule_hint')}</Field.Description>
      {/if}
    </Field.Field>
  {/if}
</Field.Group>

<Dialog.Footer>
  <Button variant="outline" size="sm" onclick={onBack}>{$t('courses.copy_course.run_cohort.back')}</Button>
  <Button
    size="sm"
    onclick={handleSubmit}
    disabled={!canSubmit}
    loading={courseCohortsApi.isRunning}
    testId="run-cohort-submit"
  >
    {$t('courses.copy_course.run_cohort.submit')}
  </Button>
</Dialog.Footer>

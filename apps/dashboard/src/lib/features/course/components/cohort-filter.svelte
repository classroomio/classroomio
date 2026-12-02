<script lang="ts">
  import { page } from '$app/state';
  import { afterNavigate, goto } from '$app/navigation';
  import * as Select from '@cio/ui/base/select';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import UsersIcon from '@lucide/svelte/icons/users';
  import { COURSE_DIRECT_COHORT_ID } from '@cio/utils/constants/course-cohort';
  import { courseApi } from '$features/course/api';
  import { t } from '$lib/utils/functions/translations';
  import {
    buildCohortFilterOptions,
    getCohortFilter,
    isCohortFilteredPage,
    withCohortFilter,
    type CohortFilterOption,
    type CohortFilterStatus
  } from '$features/course/utils/cohort-filter';

  const ALL_COHORTS = 'all';

  const STATUS_DOT: Record<CohortFilterStatus, string> = {
    open: 'bg-emerald-500',
    upcoming: 'bg-amber-500',
    closed: 'ui:bg-muted-foreground'
  };

  let rememberedCohortId: string | undefined;
  let rememberedCourseId: string | undefined;

  const courseId = $derived(courseApi.course?.id ?? '');
  const options = $derived(
    buildCohortFilterOptions(courseApi.course?.enrollmentGroups ?? [], courseApi.course?.group?.members ?? [])
  );
  const hasCohorts = $derived(options.some((option) => option.cohortId));
  const isVisible = $derived(hasCohorts && isCohortFilteredPage(page.url.pathname, courseId));
  const selected = $derived(getCohortFilter(page.url) ?? ALL_COHORTS);
  const selectedOption = $derived(options.find((option) => option.value === selected));
  const totalStudents = $derived(options.reduce((sum, option) => sum + option.studentCount, 0));

  function optionLabel(option: CohortFilterOption): string {
    return option.cohortId ? (option.name ?? '') : t.get('course.cohorts.filter.direct');
  }

  function remember(cohortId: string | undefined) {
    rememberedCohortId = cohortId;
    rememberedCourseId = courseId;
  }

  function handleChange(value: string) {
    const cohortId = value === ALL_COHORTS ? undefined : value;
    remember(cohortId);

    void goto(withCohortFilter(page.url, cohortId), { keepFocus: true, noScroll: true });
  }

  afterNavigate(({ to }) => {
    if (!to || !isVisible) return;

    const current = getCohortFilter(to.url);
    if (current) {
      remember(current);
      return;
    }

    if (!rememberedCohortId || rememberedCourseId !== courseId) return;

    void goto(withCohortFilter(to.url, rememberedCohortId), { replaceState: true, keepFocus: true, noScroll: true });
  });
</script>

{#if isVisible}
  <Select.Root type="single" value={selected} onValueChange={handleChange}>
    <Select.Trigger
      size="sm"
      class="h-7 max-w-[220px] gap-1.5 text-xs"
      aria-label={$t('course.cohorts.filter.label')}
      data-testid="course-cohort-filter"
    >
      <UsersIcon size={14} class="ui:text-muted-foreground shrink-0" />
      <span class="truncate">
        {selectedOption ? optionLabel(selectedOption) : $t('course.cohorts.filter.all')}
      </span>
    </Select.Trigger>
    <Select.Content class="min-w-[240px]">
      <Select.Item value={ALL_COHORTS} label={$t('course.cohorts.filter.all')}>
        <span class="flex w-full items-center justify-between gap-3">
          <span>{$t('course.cohorts.filter.all')}</span>
          <span class="ui:text-muted-foreground text-xs tabular-nums">{totalStudents}</span>
        </span>
      </Select.Item>
      <Select.Separator />
      {#each options as option (option.value)}
        <Select.Item value={option.value} label={optionLabel(option)}>
          <span class="flex w-full items-center justify-between gap-3">
            <span class="flex min-w-0 items-center gap-2">
              {#if option.value === COURSE_DIRECT_COHORT_ID}
                <Tooltip.Root>
                  <Tooltip.Trigger>
                    {#snippet child({ props })}
                      <span {...props} class="truncate">{optionLabel(option)}</span>
                    {/snippet}
                  </Tooltip.Trigger>
                  <Tooltip.Content side="right">{$t('course.cohorts.filter.direct_hint')}</Tooltip.Content>
                </Tooltip.Root>
              {:else}
                <span
                  class={['h-2 w-2 shrink-0 rounded-full', STATUS_DOT[option.status]]}
                  title={$t(`course.cohorts.filter.status_${option.status}`)}
                ></span>
                <span class="truncate">{optionLabel(option)}</span>
              {/if}
            </span>
            <span class="ui:text-muted-foreground text-xs tabular-nums">{option.studentCount}</span>
          </span>
        </Select.Item>
      {/each}
    </Select.Content>
  </Select.Root>
{/if}

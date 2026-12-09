<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { useSidebar } from '@cio/ui/base/sidebar';
  import { GoalIcon } from '@cio/ui/custom/moving-icons';
  import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
  import { COURSE_DIRECT_COHORT_ID } from '@cio/utils/constants/course-cohort';
  import { courseApi } from '$features/course/api';
  import { t } from '$lib/utils/functions/translations';
  import {
    buildCohortFilterOptions,
    getCohortFilter,
    getDefaultCohortId,
    isCohortFilteredPage,
    withCohortFilter
  } from '$features/course/utils/cohort-filter';

  const sidebar = useSidebar();

  const courseId = $derived(courseApi.course?.id ?? '');
  const options = $derived(
    buildCohortFilterOptions(courseApi.course?.enrollmentGroups ?? [], courseApi.course?.group?.members ?? [])
  );
  const cohortOptions = $derived(options.filter((option) => option.cohortId));
  const hasDirectOption = $derived(options.some((option) => option.value === COURSE_DIRECT_COHORT_ID));
  const isVisible = $derived(cohortOptions.length > 0 && isCohortFilteredPage(page.url.pathname, courseId));
  const selected = $derived(
    getCohortFilter(page.url) ?? getDefaultCohortId(courseApi.course?.enrollmentGroups ?? []) ?? ''
  );
  const selectedLabel = $derived.by(() => {
    if (selected === COURSE_DIRECT_COHORT_ID) return $t('course.cohorts.filter.direct');

    const cohort = cohortOptions.find((option) => option.value === selected);

    return cohort?.name ?? '';
  });
  const isCollapsed = $derived(!sidebar.open && !sidebar.isMobile);

  function handleChange(value: string) {
    void goto(withCohortFilter(page.url, value), { keepFocus: true, noScroll: true });
  }
</script>

{#if isVisible}
  <Sidebar.MenuItem class="mb-1">
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Sidebar.MenuButton
            {...props}
            size="lg"
            class="ui:border-sidebar-border ui:data-[state=open]:bg-sidebar-accent border"
            data-testid="course-cohort-filter"
          >
            <GoalIcon size={16} class="mx-auto shrink-0" />
            {#if !isCollapsed}
              <div class="grid flex-1 text-left leading-tight">
                <span class="ui:text-muted-foreground truncate text-xs">{$t('course.cohorts.filter.label')}</span>
                <span class="truncate text-sm font-medium">{selectedLabel}</span>
              </div>
              <ChevronsUpDownIcon class="ml-auto size-4 shrink-0" />
            {/if}
          </Sidebar.MenuButton>
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        class="w-(--bits-dropdown-menu-anchor-width) min-w-56"
        align="start"
        side={isCollapsed ? 'right' : 'bottom'}
        sideOffset={4}
      >
        <DropdownMenu.RadioGroup value={selected} onValueChange={handleChange}>
          {#each cohortOptions as option (option.value)}
            <DropdownMenu.RadioItem value={option.value}>
              <span class="truncate">{option.name}</span>
            </DropdownMenu.RadioItem>
          {/each}
          {#if hasDirectOption}
            <DropdownMenu.Separator />
            <DropdownMenu.RadioItem value={COURSE_DIRECT_COHORT_ID} title={$t('course.cohorts.filter.direct_hint')}>
              {$t('course.cohorts.filter.direct')}
            </DropdownMenu.RadioItem>
          {/if}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  </Sidebar.MenuItem>
{/if}

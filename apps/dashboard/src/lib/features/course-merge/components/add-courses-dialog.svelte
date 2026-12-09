<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import * as ResourceListRow from '@cio/ui/custom/resource-list-row';
  import { Button } from '@cio/ui/base/button';
  import { Search } from '@cio/ui/custom/search';
  import { SvelteSet } from 'svelte/reactivity';
  import { CourseListRow } from '$features/course/components';
  import type { OrgCourses } from '$features/course/types';
  import { t } from '$lib/utils/functions/translations';
  import { filterMergeCandidates } from '../utils/merge-utils';

  interface Props {
    open: boolean;
    courses: OrgCourses;
    courseIds: string[];
    maxCourses: number;
    onAdd: (courseIds: string[]) => void;
  }

  let { open = $bindable(), courses, courseIds, maxCourses, onAdd }: Props = $props();

  let search = $state('');
  const pickedIds = new SvelteSet<string>();

  const publishedCourses = $derived(courses.filter((course) => course.isPublished));
  const visibleCourses = $derived(filterMergeCandidates(publishedCourses, search));
  const remainingSlots = $derived(Math.max(0, maxCourses - courseIds.length - pickedIds.size));

  function resetPicks() {
    search = '';
    pickedIds.clear();
  }

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      resetPicks();
    }
  }

  function togglePick(courseId: string) {
    if (pickedIds.has(courseId)) {
      pickedIds.delete(courseId);
      return;
    }

    pickedIds.add(courseId);
  }

  function confirmPicks() {
    const ordered = courses.filter((course) => pickedIds.has(course.id)).map((course) => course.id);
    onAdd(ordered);
    handleOpenChange(false);
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="flex max-h-[85vh] w-full flex-col gap-4 sm:max-w-5xl" data-testid="course-merge-add-dialog">
    <Dialog.Header>
      <Dialog.Title>{$t('course.merge.choose.add_dialog.title')}</Dialog.Title>
      <Dialog.Description>
        {$t('course.merge.choose.add_dialog.description', { max: maxCourses })}
      </Dialog.Description>
    </Dialog.Header>

    <Search
      class="w-full max-w-none"
      placeholder={$t('course.merge.choose.add_dialog.search_placeholder')}
      bind:value={search}
    />

    <div class="ui:border-border min-h-0 flex-1 overflow-y-auto rounded-md border">
      {#if visibleCourses.length === 0}
        <p class="ui:text-muted-foreground p-6 text-center text-sm">
          {$t('course.merge.choose.add_dialog.empty')}
        </p>
      {:else}
        <ResourceListRow.Group class="@container rounded-none border-0">
          {#each visibleCourses as course (course.id)}
            {@const inMerge = courseIds.includes(course.id)}
            {@const picked = pickedIds.has(course.id)}
            <CourseListRow
              id={course.id}
              slug={course.slug ?? ''}
              title={course.title}
              bannerImage={course.bannerImage ?? null}
              type={course.type}
              description={course.description}
              isPublished={course.isPublished ?? false}
              lessonCount={course.lessonCount}
              exerciseCount={'exerciseCount' in course ? (course.exerciseCount ?? 0) : 0}
              activityCount={'activityCount' in course ? (course.activityCount ?? 0) : 0}
              format={'format' in course ? ((course.format as string | null) ?? null) : null}
              moduleCount={'moduleCount' in course ? ((course.moduleCount as number | null) ?? null) : null}
              totalStudents={'totalStudents' in course ? course.totalStudents : 0}
              updatedAt={'updatedAt' in course ? (course.updatedAt ?? null) : null}
              tags={('tags' in course && Array.isArray(course.tags) ? course.tags : []) as Array<{
                id: string;
                name: string;
                slug: string;
                color?: string | null;
              }>}
              selectable
              selected={inMerge || picked}
              selectionDisabled={inMerge || (!picked && remainingSlots === 0)}
              onSelect={() => togglePick(course.id)}
            />
          {/each}
        </ResourceListRow.Group>
      {/if}
    </div>

    {#if remainingSlots === 0}
      <p class="ui:text-muted-foreground text-sm">
        {$t('course.merge.choose.limit_reached', { max: maxCourses })}
      </p>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => handleOpenChange(false)}>
        {$t('course.merge.choose.add_dialog.cancel')}
      </Button>
      <Button size="sm" disabled={pickedIds.size === 0} onclick={confirmPicks} testId="course-merge-add-confirm">
        {$t('course.merge.choose.add_dialog.confirm', { count: pickedIds.size })}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

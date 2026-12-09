<script lang="ts">
  import { LearningEntityIcon } from '$features/ui';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { MachineEmptyCourses } from '@cio/ui/custom/animation';
  import { Empty } from '@cio/ui/custom/empty';
  import { dndzone } from 'svelte-dnd-action';
  import { untrack } from 'svelte';
  import { learningPathApi, pathCoursesApi } from '../api';
  import { AddCourseToPathModal, CourseRow, UnlockToggle } from '../components';
  import {
    PathCourseDueDialog,
    PathCourseRemoveDialog,
    PathCourseRequirementDialog
  } from '../components/course-settings';
  import type { LearningPathCourseItem, LearningPathDetail } from '../utils/types';

  interface Props {
    path: LearningPathDetail;
    reorder?: boolean;
    showAddDialog?: boolean;
  }

  let { path, reorder = $bindable(false), showAddDialog = $bindable(false) }: Props = $props();

  let courseItems = $state<LearningPathCourseItem[]>([]);
  let courseToRemove = $state<LearningPathCourseItem | null>(null);
  let requirementCourse = $state<LearningPathCourseItem | null>(null);
  let dueCourse = $state<LearningPathCourseItem | null>(null);
  let isRemoving = $state(false);
  let isUpdatingUnlock = $state(false);
  // Seeded from the loaded path; the effect below keeps it in sync with later loads
  // while `handleUnlockToggle` updates it optimistically.
  let sequentialUnlock = $state(untrack(() => path.sequentialUnlock));

  $effect(() => {
    sequentialUnlock = path.sequentialUnlock;
  });

  $effect(() => {
    if (path && path.courses) {
      courseItems = [...path.courses];
    }
  });

  const visibleItems = $derived(courseItems.filter((course) => course.visibility === 'active'));
  const totalCourses = $derived(visibleItems.length);
  const totalLessons = $derived(visibleItems.reduce((acc, c) => acc + (c.lessonsCount || 0), 0));
  const totalExercises = $derived(visibleItems.reduce((acc, c) => acc + (c.exercisesCount || 0), 0));

  function handleDndConsider(e: CustomEvent<{ items: LearningPathCourseItem[] }>) {
    courseItems = e.detail.items;
  }

  function handleDndFinalize(e: CustomEvent<{ items: LearningPathCourseItem[] }>) {
    const updated = e.detail.items.map((item, index) => ({
      ...item,
      order: index + 1
    }));
    courseItems = updated;
    path.courses = updated;
  }

  async function handleUnlockToggle(nextChecked: boolean) {
    if (isUpdatingUnlock) return;

    isUpdatingUnlock = true;
    const previousChecked = sequentialUnlock;
    sequentialUnlock = nextChecked;

    try {
      const result = await learningPathApi.update(path.id, { sequentialUnlock: nextChecked });
      if (!result) {
        sequentialUnlock = previousChecked;
      } else {
        path.sequentialUnlock = result.sequentialUnlock;
        sequentialUnlock = result.sequentialUnlock;
      }
    } catch (err) {
      sequentialUnlock = previousChecked;
      console.error('Failed to update sequential unlock setting:', err);
      snackbar.error();
    } finally {
      isUpdatingUnlock = false;
    }
  }

  function handleOpenRemoveDialog(course: LearningPathCourseItem) {
    courseToRemove = course;
  }

  async function handleToggleVisibility(course: LearningPathCourseItem) {
    await pathCoursesApi.updateCourseSettings(path.id, course.courseId, { isActive: !course.isActive });
  }

  async function handleHideInstead() {
    if (!courseToRemove) return;

    isRemoving = true;
    const hidden = await pathCoursesApi.updateCourseSettings(path.id, courseToRemove.courseId, { isActive: false });
    isRemoving = false;

    if (hidden) {
      courseToRemove = null;
    }
  }

  function handleSetPublished(course: LearningPathCourseItem, isPublished: boolean) {
    void pathCoursesApi.setCoursePublished(course, isPublished);
  }

  async function handleConfirmRemove() {
    if (!courseToRemove) return;

    isRemoving = true;
    try {
      await pathCoursesApi.removeCourse(path.id, courseToRemove.courseId);
    } catch (err) {
      console.error('Failed to remove course from learning path:', err);
      snackbar.error();
    } finally {
      courseToRemove = null;
      isRemoving = false;
    }
  }
</script>

{#if courseToRemove}
  <PathCourseRemoveDialog
    course={courseToRemove}
    isWorking={isRemoving}
    onHide={handleHideInstead}
    onRemove={handleConfirmRemove}
    onClose={() => (courseToRemove = null)}
  />
{/if}

{#if requirementCourse}
  <PathCourseRequirementDialog pathId={path.id} course={requirementCourse} onClose={() => (requirementCourse = null)} />
{/if}

{#if dueCourse}
  <PathCourseDueDialog pathId={path.id} course={dueCourse} {sequentialUnlock} onClose={() => (dueCourse = null)} />
{/if}

<div class="w-full pb-12">
  <!-- Stats row matching Course lessons.svelte -->
  {#if courseItems.length > 0}
    <div class="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div class="ui:border-border flex flex-col gap-1 rounded-lg border px-4 py-3">
        <div class="ui:text-muted-foreground flex items-center gap-2 text-xs font-medium">
          <LearningEntityIcon type="course" size={14} />
          <span>{$t('learningPath.workspace.tabs.courses')}</span>
        </div>
        <p class="text-2xl font-semibold tabular-nums">{totalCourses}</p>
      </div>
      <div class="ui:border-border flex flex-col gap-1 rounded-lg border px-4 py-3">
        <div class="ui:text-muted-foreground flex items-center gap-2 text-xs font-medium">
          <LearningEntityIcon type="lesson" size={14} />
          <span>{$t('learningPath.courses.lessons')}</span>
        </div>
        <p class="text-2xl font-semibold tabular-nums">{totalLessons}</p>
      </div>
      <div class="ui:border-border flex flex-col gap-1 rounded-lg border px-4 py-3">
        <div class="ui:text-muted-foreground flex items-center gap-2 text-xs font-medium">
          <LearningEntityIcon type="exercise" size={14} />
          <span>{$t('learningPath.courses.exercises')}</span>
        </div>
        <p class="text-2xl font-semibold tabular-nums">{totalExercises}</p>
      </div>
    </div>
  {/if}

  {#if courseItems.length > 0}
    <!-- Unlock in order toggle rule -->
    <UnlockToggle checked={sequentialUnlock} disabled={isUpdatingUnlock} onToggle={handleUnlockToggle} />
  {/if}

  {#if courseItems.length === 0}
    <Empty
      title={$t('learningPath.builder.empty_title')}
      description={$t('learningPath.builder.empty_description')}
      variant="page"
    >
      {#snippet media()}
        <div class="mx-auto h-52 w-full max-w-[340px]">
          <MachineEmptyCourses enrolled={$t('course_templates.empty.enrolled').toLocaleUpperCase()} />
        </div>
      {/snippet}
    </Empty>
  {:else}
    <!-- Reorder hint if reordering -->
    {#if reorder}
      <p class="ui:text-muted-foreground mb-3 text-center text-xs italic">
        {$t('learningPath.builder.drag_hint')}
      </p>
    {/if}

    <!-- Draggable Courses List -->
    <div
      use:dndzone={{
        items: courseItems,
        flipDurationMs: 200,
        dragDisabled: !reorder,
        dropTargetStyle: {
          border: '2px #1d4ed8 solid',
          'border-style': 'dashed',
          borderRadius: '0.5rem'
        }
      }}
      onconsider={handleDndConsider}
      onfinalize={handleDndFinalize}
      data-testid="path-builder-course-list"
      class="space-y-2.5 px-1 py-1 {reorder ? 'cursor-grab active:cursor-grabbing' : ''}"
    >
      {#each courseItems as course, index (course.id)}
        <CourseRow
          {course}
          order={index + 1}
          {reorder}
          isUpdating={pathCoursesApi.publishingCourseIds.has(course.courseId)}
          onSetPublished={handleSetPublished}
          onRemove={handleOpenRemoveDialog}
          onEditRequirement={(selected) => (requirementCourse = selected)}
          onEditDueDate={(selected) => (dueCourse = selected)}
          onToggleVisibility={handleToggleVisibility}
        />
      {/each}
    </div>
  {/if}
</div>

<!-- Add Course Dialog -->
<AddCourseToPathModal bind:open={showAddDialog} pathId={path.id} onClose={() => (showAddDialog = false)} />

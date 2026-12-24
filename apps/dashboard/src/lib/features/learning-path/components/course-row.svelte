<script lang="ts">
  import { resolve } from '$app/paths';
  import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import CoursePublishBadge from '$features/course/components/course-publish-badge.svelte';
  import { DEFAULT_COURSE_BANNER_IMAGE } from '@cio/ui';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import FlagIcon from '@lucide/svelte/icons/flag';
  import CalendarClockIcon from '@lucide/svelte/icons/calendar-clock';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { t } from '$lib/utils/functions/translations';
  import type { LearningPathCourseItem } from '../utils/types';
  import CourseContentIcon from '$lib/features/course/components/course-content-icon.svelte';
  import { ContentType } from '@cio/utils';
  import { MoneyIcon } from '@cio/ui/custom/moving-icons';
  import PathCourseMenu from './path-course-menu.svelte';
  import { dueLabel, requirementLabel } from '../utils/path-course-settings';

  interface Props {
    course: LearningPathCourseItem;
    order?: number;
    reorder?: boolean;
    isUpdating?: boolean;
    onSetPublished: (course: LearningPathCourseItem, isPublished: boolean) => void;
    onRemove: (course: LearningPathCourseItem) => void;
    onEditRequirement?: (course: LearningPathCourseItem) => void;
    onEditDueDate?: (course: LearningPathCourseItem) => void;
    onToggleVisibility?: (course: LearningPathCourseItem) => void;
  }

  let {
    course,
    order = course.order,
    reorder = false,
    isUpdating = false,
    onSetPublished,
    onRemove,
    onEditRequirement,
    onEditDueDate,
    onToggleVisibility
  }: Props = $props();

  const isVisible = $derived(course.visibility === 'active');
  const requirement = $derived(requirementLabel(course));
  const due = $derived(dueLabel(course));
  const positionLabel = $derived(course.learnerPosition ?? '—');

  const formattedPrice = $derived(
    course.cost > 0
      ? new Intl.NumberFormat(undefined, {
          style: 'currency',
          currency: course.currency
        }).format(course.cost)
      : $t('courses.pricing_free')
  );

  const metaChipClass =
    'ui:bg-muted ui:text-muted-foreground inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px]';
</script>

<div
  class="ui:bg-card ui:text-card-foreground flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-lg border p-3 transition {reorder
    ? 'cursor-grab active:cursor-grabbing'
    : 'ui:border-border hover:ui:border-ring/50'} {isVisible ? '' : 'opacity-60'}"
  style={reorder ? 'border: 2px #1d4ed8 solid; border-style: dashed; cursor: grab;' : ''}
>
  {#if reorder}
    <span
      class="ui:text-muted-foreground hover:ui:text-foreground cursor-grab transition active:cursor-grabbing"
      aria-label={$t('learningPath.builder.drag_hint')}
    >
      <GripVerticalIcon class="size-4" />
    </span>
  {/if}

  <span
    class="ui:bg-primary/10 ui:text-primary flex size-6 shrink-0 items-center justify-center rounded text-xs font-semibold tabular-nums"
  >
    {reorder ? order : positionLabel}
  </span>

  <img
    src={course.coverImage || DEFAULT_COURSE_BANNER_IMAGE}
    alt=""
    loading="lazy"
    class="ui:bg-muted hidden aspect-video w-24 shrink-0 rounded-md object-cover sm:block"
    data-testid="path-course-banner"
  />

  <div class="min-w-0 flex-1 overflow-hidden">
    <div class="flex min-w-0 items-center gap-2">
      {#if reorder}
        <span class="ui:text-foreground block min-w-0 truncate text-sm font-medium" title={course.title}>
          {course.title}
        </span>
      {:else}
        <a
          href={resolve(`/courses/${course.courseId}`, {})}
          class="ui:text-foreground block min-w-0 truncate text-sm font-medium hover:underline"
          title={course.title}
        >
          {course.title}
        </a>
      {/if}

      <CoursePublishBadge isPublished={course.isPublished} />
    </div>

    <div class="mt-1 flex flex-wrap items-center gap-2">
      <span class={metaChipClass}>
        <CourseContentIcon type={ContentType.Lesson} size={12} colored={false} />
        {$t('learningPath.builder.lessons_count', { count: course.lessonsCount })}
      </span>

      <span class={metaChipClass}>
        <CourseContentIcon type={ContentType.Exercise} size={12} colored={false} />
        {$t('learningPath.builder.exercises_count', { count: course.exercisesCount })}
      </span>

      <span class={metaChipClass}>
        <MoneyIcon class="size-3 [&_svg]:h-3 [&_svg]:w-3" />
        {formattedPrice}
      </span>

      {#if course.visibility === 'hidden'}
        <span class={metaChipClass}>
          <EyeOffIcon class="size-3" />
          {$t('learningPath.course_settings.chip.hidden')}
        </span>
      {:else if course.visibility === 'course_unpublished'}
        <span class={metaChipClass}>
          <EyeOffIcon class="size-3" />
          {$t('learningPath.course_settings.chip.course_unpublished')}
        </span>
      {/if}

      {#if requirement}
        <span class={metaChipClass}>
          <FlagIcon class="size-3" />
          {$t(requirement.key, requirement.params)}
        </span>
      {/if}

      {#if due}
        <span class={metaChipClass}>
          <CalendarClockIcon class="size-3" />
          {$t(due.key, due.params)}
        </span>
      {/if}

      {#if course.requirementNeedsAttention}
        <span
          class="ui:bg-destructive/10 ui:text-destructive inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
          title={$t('learningPath.course_settings.chip.needs_attention_hint')}
        >
          <TriangleAlertIcon class="size-3" />
          {$t('learningPath.course_settings.chip.needs_attention')}
        </span>
      {/if}
    </div>
  </div>

  {#if reorder}
    <span
      class="ui:text-muted-foreground flex size-8 shrink-0 items-center justify-center opacity-40"
      aria-hidden="true"
    >
      <EllipsisVerticalIcon class="size-4" />
    </span>
  {:else}
    <div class="flex shrink-0 items-center gap-1">
      <PathCourseMenu {course} {isUpdating} {onSetPublished} {onRemove} />

      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}
            <IconButton
              {...props}
              variant="secondary"
              class="size-8"
              aria-label={$t('learningPath.course_settings.menu.label')}
              title={$t('learningPath.course_settings.menu.label')}
            >
              <EllipsisVerticalIcon class="size-4" />
            </IconButton>
          {/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item onclick={() => onEditRequirement?.(course)}>
            <FlagIcon class="size-4" />
            {$t('learningPath.course_settings.menu.requirement')}
          </DropdownMenu.Item>
          <DropdownMenu.Item onclick={() => onEditDueDate?.(course)}>
            <CalendarClockIcon class="size-4" />
            {$t('learningPath.course_settings.menu.due_date')}
          </DropdownMenu.Item>
          <DropdownMenu.Item onclick={() => onToggleVisibility?.(course)}>
            {#if course.isActive}
              <EyeOffIcon class="size-4" />
              {$t('learningPath.course_settings.menu.hide')}
            {:else}
              <EyeIcon class="size-4" />
              {$t('learningPath.course_settings.menu.show')}
            {/if}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  {/if}
</div>

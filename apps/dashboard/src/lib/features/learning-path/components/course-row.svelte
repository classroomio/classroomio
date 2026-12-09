<script lang="ts">
  import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import { Badge } from '@cio/ui/base/badge';
  import { DEFAULT_COURSE_BANNER_IMAGE } from '@cio/ui';
  import { t } from '$lib/utils/functions/translations';
  import type { LearningPathCourseItem } from '../utils/types';
  import CourseContentIcon from '$lib/features/course/components/course-content-icon.svelte';
  import { ContentType } from '@cio/utils';
  import { MoneyIcon } from '@cio/ui/custom/moving-icons';
  import PathCourseMenu from './path-course-menu.svelte';

  interface Props {
    course: LearningPathCourseItem;
    order?: number;
    reorder?: boolean;
    isUpdating?: boolean;
    onSetPublished: (course: LearningPathCourseItem, isPublished: boolean) => void;
    onRemove: (course: LearningPathCourseItem) => void;
  }

  let { course, order = course.order, reorder = false, isUpdating = false, onSetPublished, onRemove }: Props = $props();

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
    : 'ui:border-border hover:ui:border-ring/50'}"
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
    {order}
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
          href={`/courses/${course.courseId}`}
          target="_blank"
          rel="noopener noreferrer"
          class="ui:text-foreground block min-w-0 truncate text-sm font-medium hover:underline"
          title={course.title}
        >
          {course.title}
        </a>
      {/if}

      {#if course.isPublished}
        <Badge
          variant="outline"
          class="ui:border-primary/30 ui:bg-primary/10 ui:text-primary shrink-0 text-[11px]"
          data-testid="path-course-published"
        >
          {$t('learningPath.builder.published')}
        </Badge>
      {:else}
        <Badge variant="outline" class="shrink-0 text-[11px]" data-testid="path-course-unpublished">
          {$t('learningPath.builder.unpublished')}
        </Badge>
      {/if}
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
    <div class="shrink-0">
      <PathCourseMenu {course} {isUpdating} {onSetPublished} {onRemove} />
    </div>
  {/if}
</div>

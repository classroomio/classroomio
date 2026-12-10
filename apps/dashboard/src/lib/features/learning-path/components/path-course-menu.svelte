<script lang="ts">
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { Button } from '@cio/ui/base/button';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import GlobeIcon from '@lucide/svelte/icons/globe';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import LayoutTemplateIcon from '@lucide/svelte/icons/layout-template';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import UsersIcon from '@lucide/svelte/icons/users';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { currentOrgDomain } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { openCoursePreview } from '$features/course/utils/course-preview';
  import type { LearningPathCourseItem } from '../utils/types';

  interface Props {
    course: LearningPathCourseItem;
    isUpdating?: boolean;
    onSetPublished: (course: LearningPathCourseItem, isPublished: boolean) => void;
    onRemove: (course: LearningPathCourseItem) => void;
  }

  let { course, isUpdating = false, onSetPublished, onRemove }: Props = $props();

  function openCoursePage(path: string) {
    goto(resolve(path, {})).catch((error) => {
      console.error('Failed to open course page:', error);
      snackbar.error('snackbar.something');
    });
  }

  function handleViewCourseSite() {
    openCoursePreview({
      courseId: course.courseId,
      courseSlug: course.slug,
      currentOrgDomain: $currentOrgDomain
    });
  }
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger disabled={isUpdating}>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="secondary"
        size="icon"
        class="size-8"
        loading={isUpdating}
        title={$t('learningPath.builder.course_actions')}
        aria-label={$t('learningPath.builder.course_actions')}
        testId="path-course-actions"
      >
        <EllipsisVerticalIcon class="size-4" />
      </Button>
    {/snippet}
  </DropdownMenu.Trigger>

  <DropdownMenu.Content align="end" class="w-52">
    {#if course.isPublished}
      <DropdownMenu.Item onclick={handleViewCourseSite}>
        <GlobeIcon class="size-4" />
        {$t('courses.course_card.context_menu.view_course_site')}
      </DropdownMenu.Item>
      <DropdownMenu.Item onclick={() => onSetPublished(course, false)}>
        <EyeOffIcon class="size-4" />
        {$t('learningPath.builder.unpublish_course')}
      </DropdownMenu.Item>
    {:else}
      <DropdownMenu.Item onclick={() => onSetPublished(course, true)}>
        <GlobeIcon class="size-4" />
        {$t('courses.course_card.context_menu.publish_course')}
      </DropdownMenu.Item>
    {/if}

    <DropdownMenu.Separator />

    <DropdownMenu.Item onclick={() => openCoursePage(`/courses/${course.courseId}`)}>
      <BookOpenIcon class="size-4" />
      {$t('learningPath.builder.open_course')}
    </DropdownMenu.Item>
    <DropdownMenu.Item onclick={() => openCoursePage(`/courses/${course.courseId}/landingpage`)}>
      <LayoutTemplateIcon class="size-4" />
      {$t('learningPath.builder.edit_landing_page')}
    </DropdownMenu.Item>
    <DropdownMenu.Item onclick={() => openCoursePage(`/courses/${course.courseId}/people`)}>
      <UsersIcon class="size-4" />
      {$t('learningPath.builder.course_people')}
    </DropdownMenu.Item>
    <DropdownMenu.Item onclick={() => openCoursePage(`/courses/${course.courseId}/settings`)}>
      <SettingsIcon class="size-4" />
      {$t('learningPath.builder.course_settings')}
    </DropdownMenu.Item>

    <DropdownMenu.Separator />

    <DropdownMenu.Item variant="destructive" onclick={() => onRemove(course)}>
      <Trash2Icon class="size-4" />
      {$t('learningPath.builder.remove_course')}
    </DropdownMenu.Item>
  </DropdownMenu.Content>
</DropdownMenu.Root>

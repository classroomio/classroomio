<script lang="ts">
  import { onMount } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import * as Page from '@cio/ui/base/page';
  import * as Alert from '@cio/ui/base/alert';
  import { Button } from '@cio/ui/base/button';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import { RefreshPageData } from '$features/ui';
  import { PathBuilder } from '$features/learning-path';
  import { learningPathApi, pathCoursesApi } from '$features/learning-path/api';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    publicId: string;
  }

  let { publicId }: Props = $props();

  let reorderRequested = page.url.searchParams.get('reorder') === 'true';
  let reorder = $state(false);
  let showAddDialog = $state(false);

  onMount(() => {
    if (page.url.searchParams.has('reorder')) {
      const url = new URL(page.url);
      url.searchParams.delete('reorder');
      replaceState(resolve(`${url.pathname}${url.search}`, {}), page.state);
    }
  });

  const activePath = $derived(learningPathApi.currentPath);
  const unpublishedCourses = $derived(activePath?.courses?.filter((course) => !course.isPublished) ?? []);
  const showUnpublishedAlert = $derived(Boolean(activePath?.isPublished) && unpublishedCourses.length > 0);
  const isPublishingCourses = $derived(pathCoursesApi.publishingCourseIds.size > 0);

  $effect(() => {
    if (reorderRequested && activePath?.courses) {
      if (activePath.courses.length >= 2) {
        reorder = true;
      }
      reorderRequested = false;
    }
  });

  function handlePublishUnpublishedCourses() {
    if (!activePath) return;

    void pathCoursesApi.publishCourses(activePath.id, unpublishedCourses);
  }

  function handleRefresh() {
    if (publicId) {
      learningPathApi.refreshPath(publicId);
    }
  }

  async function handleToggleReorder() {
    if (reorder && activePath && activePath.courses && activePath.courses.length >= 2) {
      await pathCoursesApi.reorderCourses(
        activePath.id,
        activePath.courses.map((c) => c.courseId)
      );

      if (!pathCoursesApi.success) {
        return;
      }
    }

    reorder = !reorder;
  }
</script>

<Page.Root class="mx-auto flex w-[90%] px-4 md:max-w-2xl lg:max-w-3xl">
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>
        {$t('learningPath.workspace.tabs.courses')}
      </Page.Title>
    </Page.HeaderContent>
    <Page.Action>
      <div class="flex w-full justify-end gap-2">
        <Button
          variant="outline"
          onclick={handleToggleReorder}
          loading={pathCoursesApi.isLoading}
          disabled={pathCoursesApi.isLoading ||
            (!reorder && (!activePath || !activePath.courses || activePath.courses.length < 2))}
        >
          {$t(`learningPath.builder.${reorder ? 'end_reorder' : 'start_reorder'}`)}
        </Button>
        <Button onclick={() => (showAddDialog = true)} testId="path-builder-add-course">
          {$t('learningPath.builder.add_course_button')}
        </Button>
        <RefreshPageData onRefresh={handleRefresh} />
      </div>
    </Page.Action>
  </Page.Header>

  <Page.Body>
    {#snippet child()}
      {#if showUnpublishedAlert}
        <Alert.Root variant="warning" class="mb-5" data-testid="path-unpublished-courses-alert">
          <TriangleAlertIcon />
          <Alert.Title>{$t('learningPath.builder.unpublished_alert.title')}</Alert.Title>
          <Alert.Description>
            <p>{$t('learningPath.builder.unpublished_alert.description')}</p>
            <Button
              variant="outline"
              size="sm"
              class="mt-2"
              loading={isPublishingCourses}
              disabled={isPublishingCourses}
              onclick={handlePublishUnpublishedCourses}
              testId="path-publish-unpublished-courses"
            >
              {$t('learningPath.builder.unpublished_alert.publish_all')}
            </Button>
          </Alert.Description>
        </Alert.Root>
      {/if}

      {#if activePath}
        <PathBuilder path={activePath} bind:reorder bind:showAddDialog />
      {/if}
    {/snippet}
  </Page.Body>
</Page.Root>

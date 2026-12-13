<script lang="ts">
  import { LessonsPage } from '$features/course/pages';
  import ContentPageMenu from '$features/course/components/lesson/content-page-menu.svelte';
  import { Button } from '@cio/ui/base/button';
  import * as Kbd from '@cio/ui/base/kbd';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import { RefreshPageData, RoleBasedSecurity } from '$features/ui';
  import * as Page from '@cio/ui/base/page';
  import { t } from '$lib/utils/functions/translations';
  import { contentEditingStore } from '$features/course/components/content/store';
  import { openAddContentModal } from '$features/course/components/content/open-content-create';
  import { courseApi } from '$features/course/api';
  import { profile } from '$lib/utils/store/user';
  import { isSingleActivityCourse } from '$features/course/utils/course-format';
  import { getCourseContent } from '$features/course/utils/content';
  import { ContentType } from '@cio/utils/constants/content';

  let { data } = $props();

  let reorder = $state(false);

  $effect(() => {
    const activeCourseId = courseApi.course?.id;
    if (activeCourseId !== data.courseId) {
      reorder = false;
    }
  });

  const isSingleActivity = $derived(isSingleActivityCourse(courseApi.course));
  const contentData = $derived(getCourseContent(courseApi.course));
  const contentItems = $derived(
    contentData.grouped ? contentData.sections.flatMap((section) => section.items) : contentData.items
  );
  const hasActivity = $derived(contentItems.some((item) => item.type === ContentType.Activity));

  function addContent() {
    if (!data.courseId || (isSingleActivity && hasActivity)) {
      return;
    }

    openAddContentModal(data.courseId);
  }
</script>

<Page.Root class="mx-auto flex w-full px-3 sm:w-[90%] sm:px-4 md:max-w-2xl lg:max-w-3xl">
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>
        {$t('course.navItem.lessons.heading_v2')}
      </Page.Title>
    </Page.HeaderContent>
    <Page.Action>
      <div class="flex w-full justify-end gap-2">
        <RoleBasedSecurity allowedRoles={[1, 2]}>
          {#if !isSingleActivity}
            <Button variant="outline" onclick={() => (reorder = !reorder)} disabled={!!$contentEditingStore}>
              {$t(`course.navItem.lessons.add_lesson.${reorder ? 'end_reorder' : 'start_reorder'}`)}
            </Button>
          {/if}
          {#if !isSingleActivity || !hasActivity}
            <Tooltip.Provider>
              <Tooltip.Root>
                <Tooltip.Trigger>
                  {#snippet child({ props })}
                    <Button
                      {...props}
                      variant="secondary"
                      onclick={addContent}
                      disabled={!!$contentEditingStore}
                      aria-keyshortcuts="Control+Shift+N"
                    >
                      {isSingleActivity
                        ? $t('course.navItem.lessons.activities.add_package_button')
                        : $t('course.navItem.lessons.add_content')}
                    </Button>
                  {/snippet}
                </Tooltip.Trigger>
                <Tooltip.Content side="bottom" sideOffset={4}>
                  <span class="flex items-center gap-2">
                    {isSingleActivity
                      ? $t('course.navItem.lessons.activities.add_package_button')
                      : $t('course.navItem.lessons.add_content')}
                    <Kbd.Group>
                      <Kbd.Root>Ctrl</Kbd.Root>
                      <Kbd.Root>⇧</Kbd.Root>
                      <Kbd.Root>N</Kbd.Root>
                    </Kbd.Group>
                  </span>
                </Tooltip.Content>
              </Tooltip.Root>
            </Tooltip.Provider>
          {/if}
        </RoleBasedSecurity>
        {#if !isSingleActivity}
          <ContentPageMenu courseId={data.courseId} disabled={!!$contentEditingStore} />
        {/if}
        <RefreshPageData onRefresh={() => courseApi.refreshCourse(data.courseId, $profile.id)} />
      </div>
    </Page.Action>
  </Page.Header>

  <Page.Body>
    {#snippet child()}
      <LessonsPage courseId={data.courseId} bind:reorder />
    {/snippet}
  </Page.Body>
</Page.Root>

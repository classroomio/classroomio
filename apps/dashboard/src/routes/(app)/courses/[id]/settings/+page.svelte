<script lang="ts">
  import { CourseSettingsPage } from '$features/course/pages';
  import * as Page from '@cio/ui/base/page';
  import { t } from '$lib/utils/functions/translations';
  import { courseApi } from '$features/course/api';
  import { PluginSlotRenderer } from '$features/plugins/components';
  import { profile } from '$lib/utils/store/user';
  import { RefreshPageData } from '$features/ui';

  let settingsComponent: CourseSettingsPage | null = $state(null);
  let isSaving = $state(false);
  let hasUnsavedChanges = $state(false);
  let { data } = $props();

  async function handleSave() {
    isSaving = true;
    try {
      await settingsComponent?.handleSave();
    } finally {
      isSaving = false;
    }
  }

  function handleDiscard() {
    settingsComponent?.handleDiscard();
  }
</script>

<Page.Root class="mx-auto flex w-full px-3 sm:w-[90%] sm:px-4 md:max-w-3xl">
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>
        {$t('course.navItem.settings.heading')}
      </Page.Title>
    </Page.HeaderContent>
    <Page.Action>
      <RefreshPageData disabled={isSaving} onRefresh={() => courseApi.refreshCourse(data.courseId, $profile.id)} />
    </Page.Action>
  </Page.Header>
  <!-- Page.Body clips overflow-x; the extra inline room keeps AttentionHighlight's outer ring from being cut off. -->
  <Page.Body class="-mx-2 px-2">
    {#snippet child()}
      <CourseSettingsPage bind:this={settingsComponent} bind:hasUnsavedChanges />
      <PluginSlotRenderer
        target="course.settings"
        pageMode="edit"
        resource={{ type: 'course', id: data.courseId }}
        className="mt-6"
      />
    {/snippet}
  </Page.Body>
  <Page.SettingsActions
    hasChanges={hasUnsavedChanges}
    loading={isSaving}
    disabled={isSaving}
    statusLabel={$t('common.unsaved_changes.label')}
    discardLabel={$t('common.discard')}
    saveLabel={$t('common.save_changes')}
    onSave={handleSave}
    onDiscard={handleDiscard}
  />
</Page.Root>

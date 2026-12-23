<script lang="ts">
  import YoutubeVideo from './youtube-video.svelte';
  import VimeoVideo from './vimeo-video.svelte';
  import UploadVideo from './upload-video.svelte';
  import EmbedLink from './embed-link.svelte';
  import LibraryVideo from './library-video.svelte';
  import GoogleDriveVideo from './google-drive-video.svelte';
  import * as CONSTANTS from './constants';
  import { t } from '$lib/utils/functions/translations';
  import { canUploadLessonMedia } from '$lib/utils/store/org';
  import ZapIcon from '@lucide/svelte/icons/zap';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { lessonVideoUpload } from '$features/course/components/lesson/store';
  import { snackbar } from '$features/ui/snackbar/store';
  interface Props {
    lessonId?: string;
    single?: boolean;
    /** The videos go to a picker that captured them (see `captureLessonVideoPicks`), not to a lesson. */
    picking?: boolean;
    onClose?: () => void;
    /** Called when a link is saved to the media library, which can be after the dialog has closed. */
    onLinkSaved?: () => void;
  }

  let { lessonId = '', single = false, picking = false, onClose = () => {}, onLinkSaved = () => {} }: Props = $props();

  const hasTarget = $derived(Boolean(lessonId) || picking);
  const tabs = $derived(
    hasTarget ? CONSTANTS.videoTabs : CONSTANTS.videoTabs.filter((tab) => !CONSTANTS.lessonOnlyVideoTabs.has(tab.value))
  );
  let currentTab = $state(String(CONSTANTS.videoTabs[0].value));

  let dialogSession = $state(0);

  const isDialogOpen = $derived($lessonVideoUpload.isModalOpen);
  const onLinkAdded = $derived(hasTarget ? undefined : createLinkAddedHandler(dialogSession));

  $effect(() => {
    if (!isDialogOpen) return;

    return () => {
      dialogSession += 1;
    };
  });

  /** Handles links submitted in one opening of the dialog, so a late save cannot close a later opening. */
  function createLinkAddedHandler(session: number) {
    return () => {
      snackbar.success('snackbar.media_manager.video_added');
      if (session === dialogSession) $lessonVideoUpload.isModalOpen = false;
      onLinkSaved();
    };
  }
</script>

<Dialog.Root
  bind:open={$lessonVideoUpload.isModalOpen}
  onOpenChange={(open) => {
    if (!open) onClose();
  }}
>
  <Dialog.Content
    class="flex max-h-[680px] max-w-2xl! flex-col overflow-hidden"
    showCloseButton={!$lessonVideoUpload.isUploading}
    onEscapeKeydown={(e) => {
      if ($lessonVideoUpload.isUploading) e.preventDefault();
    }}
    onInteractOutside={(e) => {
      if ($lessonVideoUpload.isUploading) e.preventDefault();
    }}
    onCloseAutoFocus={(e) => {
      if ($lessonVideoUpload.isUploading) e.preventDefault();
    }}
  >
    <Dialog.Header>
      <Dialog.Title>{$t('course.navItem.lessons.materials.tabs.video.add_video.title')}</Dialog.Title>
      {#if single}
        <Dialog.Description
          >{$t('course.navItem.lessons.materials.tabs.video.add_video.single_description')}</Dialog.Description
        >
      {/if}
    </Dialog.Header>

    <UnderlineTabs.Root bind:value={currentTab} class="min-w-0">
      <UnderlineTabs.List>
        {#each tabs as item (item.value)}
          <UnderlineTabs.Trigger
            value={String(item.value)}
            disabled={$lessonVideoUpload.isUploading && currentTab !== String(item.value)}
            class="flex items-center gap-2"
          >
            {#if !$canUploadLessonMedia && item.value === 'upload'}
              <ZapIcon size={16} class="filled" />
            {:else}
              <item.icon />
            {/if}
            <span>{$t(item.title)}</span>
          </UnderlineTabs.Trigger>
        {/each}
      </UnderlineTabs.List>
      <UnderlineTabs.Content value="youtube" class="mt-3">
        <YoutubeVideo {lessonId} {single} onAdded={onLinkAdded} />
      </UnderlineTabs.Content>
      <UnderlineTabs.Content value="vimeo" class="mt-3">
        <VimeoVideo {lessonId} {single} onAdded={onLinkAdded} />
      </UnderlineTabs.Content>
      <UnderlineTabs.Content value="embed" class="mt-3">
        <EmbedLink {lessonId} {single} onAdded={onLinkAdded} />
      </UnderlineTabs.Content>
      <UnderlineTabs.Content value="upload" class="mt-3">
        <UploadVideo {lessonId} />
      </UnderlineTabs.Content>
      {#if hasTarget}
        <UnderlineTabs.Content value="library" class="mt-3">
          <LibraryVideo {lessonId} />
        </UnderlineTabs.Content>
        <UnderlineTabs.Content value="google_drive" class="mt-3">
          <GoogleDriveVideo {lessonId} />
        </UnderlineTabs.Content>
      {/if}
    </UnderlineTabs.Root>
  </Dialog.Content>
</Dialog.Root>

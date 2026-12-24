<script lang="ts">
  import { MediaModal } from '@cio/ui/custom/media-modal';

  import MediaVideoPanel from '$features/media/components/media-video-panel.svelte';
  import { ADD_MEDIA_VIDEO_SUBTITLE_KEYS } from '$features/media/utils';
  import type { AddMediaVideoTab } from '$features/media/utils';
  import { lessonVideoUpload } from '$features/course/components/lesson/store';
  import { t } from '$lib/utils/functions/translations';

  import GoogleDriveVideo from './google-drive-video.svelte';
  import LibraryVideo from './library-video.svelte';
  import UploadVideo from './upload-video.svelte';

  interface Props {
    lessonId?: string;
    single?: boolean;
    onClose?: () => void;
  }

  let { lessonId = '', single = false, onClose = () => {} }: Props = $props();

  let tab = $state<string>('upload');

  const subtitle = $derived($t(ADD_MEDIA_VIDEO_SUBTITLE_KEYS[tab as AddMediaVideoTab]));

  function handleOpenChange(open: boolean) {
    if (!open) onClose();
  }

  function handleLinkAdded(isFormOpen: boolean) {
    if (!isFormOpen) return;

    $lessonVideoUpload.isModalOpen = false;
    onClose();
  }
</script>

<MediaModal
  bind:open={$lessonVideoUpload.isModalOpen}
  title={$t('course.navItem.lessons.materials.tabs.video.add_video.title')}
  {subtitle}
  locked={$lessonVideoUpload.isUploading}
  testId="lesson-video-modal"
  onOpenChange={handleOpenChange}
>
  <MediaVideoPanel bind:tab {lessonId} {single} locked={$lessonVideoUpload.isUploading} onLinkAdded={handleLinkAdded}>
    {#snippet upload()}
      <UploadVideo {lessonId} />
    {/snippet}
    {#snippet library()}
      <LibraryVideo {lessonId} />
    {/snippet}
    {#snippet googleDrive()}
      <GoogleDriveVideo {lessonId} />
    {/snippet}
  </MediaVideoPanel>
</MediaModal>

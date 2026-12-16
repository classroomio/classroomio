<script lang="ts">
  import UploadIcon from '@lucide/svelte/icons/upload';
  import { Button } from '@cio/ui/base/button';

  import { mediaUploadManager } from '$features/media/api';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    onUploaded?: () => void;
  }

  let { onUploaded = () => {} }: Props = $props();

  let refreshedChangeCount = mediaUploadManager.libraryChangeCount;

  $effect(() => {
    const changeCount = mediaUploadManager.libraryChangeCount;
    if (changeCount === refreshedChangeCount) return;

    refreshedChangeCount = changeCount;
    onUploaded();
  });
</script>

<Button variant="outline" testId="media-upload" onclick={() => mediaUploadManager.open()}>
  <UploadIcon />
  {$t('media_manager.upload.files')}
</Button>

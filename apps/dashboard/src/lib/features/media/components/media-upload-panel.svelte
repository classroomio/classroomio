<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as FileDropZone from '@cio/ui/custom/file-drop-zone';
  import type { FileRejectedReason } from '@cio/ui/custom/file-drop-zone';
  import { formatFileSize } from '@cio/ui/custom/attachment-list';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import PlusIcon from '@lucide/svelte/icons/plus';

  import { UpgradeBanner } from '$features/ui';
  import { snackbar } from '$features/ui/snackbar/store';
  import { mediaUploadManager } from '$features/media/api';
  import {
    ADD_MEDIA_HELP_URLS,
    MEDIA_UPLOAD_MAX_FILES,
    getMediaUploadAcceptAttribute,
    getMediaUploadExtensions,
    getMediaUploadSummary,
    isMediaUploadInFlight,
    splitFilesByStorage
  } from '$features/media/utils';
  import type { MediaUploadKind, MediaUploadRejection, MediaUploadSizeLimits } from '$features/media/utils';
  import { locale, t } from '$lib/utils/functions/translations';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { canUploadLessonMedia, currentOrgLimits } from '$lib/utils/store/org';

  import MediaUploadList from './media-upload-list.svelte';

  interface Props {
    kind: MediaUploadKind;
    sizeLimits: MediaUploadSizeLimits;
  }

  let { kind, sizeLimits }: Props = $props();

  const UNSUPPORTED_TYPE_KEYS: Record<MediaUploadKind, string> = {
    video: 'media_manager.upload.errors.unsupported_video',
    document: 'media_manager.upload.errors.unsupported_document',
    image: 'media_manager.upload.errors.unsupported_image',
    scorm: 'media_manager.upload.errors.unsupported_scorm'
  };

  const maxBytes = $derived(sizeLimits[kind]);
  const acceptAttribute = $derived(getMediaUploadAcceptAttribute(kind));
  const formats = $derived(
    new Intl.ListFormat($locale || 'en', { type: 'disjunction' }).format(getMediaUploadExtensions(kind))
  );
  const hasFiles = $derived(mediaUploadManager.items.length > 0);
  const summary = $derived(
    getMediaUploadSummary({
      isUploading: mediaUploadManager.isUploading,
      doneCount: mediaUploadManager.doneCount,
      failedCount: mediaUploadManager.failedCount,
      total: mediaUploadManager.items.length
    })
  );

  function formatDropZoneLimits(size: string): string {
    return $t('media_manager.upload.add_media.drop_limits', { formats, count: MEDIA_UPLOAD_MAX_FILES, size });
  }

  function rejectionMessage(rejection: MediaUploadRejection): string {
    if (rejection.reason === 'too_large') {
      const size = formatFileSize(rejection.maxBytes ?? maxBytes);
      return $t('media_manager.upload.errors.too_large', { name: rejection.file.name, size });
    }

    if (rejection.reason === 'too_many') {
      return $t('media_manager.upload.errors.too_many', { count: MEDIA_UPLOAD_MAX_FILES });
    }

    return $t(UNSUPPORTED_TYPE_KEYS[kind], { name: rejection.file.name });
  }

  async function handleFilesPicked(files: File[]) {
    if (!$canUploadLessonMedia) {
      openLimitReachedPrompt(null);
      return;
    }

    const pendingBytes = mediaUploadManager.items
      .filter(isMediaUploadInFlight)
      .reduce((total, item) => total + item.file.size, 0);
    const storageUsage = $currentOrgLimits.storageBytes;
    const { accepted, overLimit } = splitFilesByStorage(files, storageUsage, pendingBytes);

    const rejections = mediaUploadManager.add(accepted, sizeLimits, kind);
    const messages = rejections.map(rejectionMessage);
    const uniqueMessages = messages.filter((message, index) => messages.indexOf(message) === index);

    for (const message of uniqueMessages) snackbar.error(message);

    if (overLimit.length === 0) return;

    mediaUploadManager.closeDialog();
    openLimitReachedPrompt('storageBytes');
  }

  function handleFileRejected(rejected: { reason: FileRejectedReason; file: File }) {
    if (rejected.reason === 'Maximum file size exceeded') {
      snackbar.error(rejectionMessage({ file: rejected.file, reason: 'too_large', maxBytes }));
      return;
    }

    snackbar.error(rejectionMessage({ file: rejected.file, reason: 'unsupported_type' }));
  }
</script>

<div class="flex flex-col gap-4">
  <UpgradeBanner onClick={() => mediaUploadManager.closeDialog()}>
    {$t('media_manager.upload.upgrade')}
  </UpgradeBanner>

  {#if hasFiles}
    <MediaUploadList />
  {/if}

  {#if mediaUploadManager.remainingSlots > 0}
    <div class={!$canUploadLessonMedia ? 'pointer-events-none opacity-50' : ''}>
      <FileDropZone.Root
        accept={acceptAttribute}
        maxFileSize={maxBytes}
        onUpload={handleFilesPicked}
        onFileRejected={handleFileRejected}
      >
        {#if hasFiles}
          <FileDropZone.Trigger>
            <div
              class="ui:text-muted-foreground ui:hover:bg-accent/25 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-sm transition-colors"
            >
              <PlusIcon class="size-4" />
              {$t('media_manager.upload.add_more')}
            </div>
          </FileDropZone.Trigger>
        {:else}
          <FileDropZone.Trigger
            label={$t(`media_manager.upload.add_media.drop.${kind}`)}
            formatMaxSize={formatDropZoneLimits}
          />
        {/if}
      </FileDropZone.Root>
    </div>
  {/if}

  {#if hasFiles}
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="ui:text-muted-foreground text-sm" aria-live="polite">{$t(summary.key, summary.values)}</p>
      {#if mediaUploadManager.isUploading}
        <Button variant="outline" testId="media-upload-minimize" onclick={() => mediaUploadManager.minimize()}>
          {$t('media_manager.upload.keep_in_background')}
        </Button>
      {:else}
        <Button testId="media-upload-done" onclick={() => mediaUploadManager.dismiss()}>
          {$t('media_manager.upload.done')}
        </Button>
      {/if}
    </div>
  {:else if kind === 'video'}
    <Button variant="outline" class="w-fit" href={ADD_MEDIA_HELP_URLS.upload} target="_blank" rel="noopener noreferrer">
      <ExternalLinkIcon />
      {$t('media_manager.upload.add_media.help.upload')}
    </Button>
  {/if}

  <p class="ui:text-muted-foreground text-sm">{$t(`media_manager.upload.add_media.notes.${kind}`)}</p>
</div>

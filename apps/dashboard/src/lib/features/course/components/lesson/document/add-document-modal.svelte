<script lang="ts">
  import { lessonDocUpload } from '../store';
  import { snackbar } from '$features/ui/snackbar/store';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import { UpgradeBanner } from '$features/ui';
  import { canUploadLessonMedia } from '$lib/utils/store/org';
  import * as Tabs from '@cio/ui/base/tabs';
  import { MediaModal } from '@cio/ui/custom/media-modal';
  import LibraryIcon from '@lucide/svelte/icons/library';
  import UploadIcon from '@lucide/svelte/icons/upload';
  import * as FileDropZone from '@cio/ui/custom/file-drop-zone';
  import type { FileRejectedReason } from '@cio/ui/custom/file-drop-zone';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import { formatFileSize } from '@cio/ui/custom/attachment-list';
  import { LESSON_DOCUMENT_ACCEPTED_TYPES, getFileUploadAcceptAttribute } from '@cio/utils/file-upload';
  import { MAX_DOCUMENT_UPLOAD_FILES } from '$features/course/utils/document-upload-utils';
  import { UploadFileCard } from '@cio/ui/custom/upload-file-card';
  import type { UploadFileCardLabels } from '@cio/ui/custom/upload-file-card';
  import { DocumentUploadQueue } from './document-upload-queue.svelte';
  import LibraryDocument from './library-document.svelte';

  interface Props {
    lessonId?: string;
    onClose?: () => void;
  }

  let { lessonId = '', onClose = () => {} }: Props = $props();

  const keyPrefix = 'course.navItem.lessons.materials.tabs.document';
  const acceptAttribute = getFileUploadAcceptAttribute(LESSON_DOCUMENT_ACCEPTED_TYPES);
  const maxDocumentSize = getResolvedUploadLimits().documentBytes;

  const queue = new DocumentUploadQueue();

  let currentTab = $state('upload');

  const subtitleKey = $derived(
    currentTab === 'library'
      ? 'media_manager.upload.add_media.sources.library.document'
      : 'media_manager.upload.add_media.document.description'
  );

  let isDisabled = $derived(!$canUploadLessonMedia);

  let cardLabels: UploadFileCardLabels = $derived({
    queued: $t(`${keyPrefix}.queued`),
    completed: $t(`${keyPrefix}.completed`),
    failed: $t(`${keyPrefix}.failed`),
    retry: $t('course.navItem.lessons.materials.blocks.document.try_again'),
    remove: $t(`${keyPrefix}.remove_document`),
    uploading: (percent) => $t(`${keyPrefix}.uploading_progress`, { percent }),
    transferred: (uploaded, total) => $t(`${keyPrefix}.size_progress`, { uploaded, total })
  });

  function handleOpenChange(isOpen: boolean) {
    if (isOpen) {
      $lessonDocUpload.isModalOpen = true;
      return;
    }

    if (queue.isUploading) {
      $lessonDocUpload.isModalOpen = true;
      return;
    }

    $lessonDocUpload.isModalOpen = false;
    currentTab = 'upload';
    queue.reset();
    onClose();
  }

  async function handleFilesUpload(files: File[]) {
    if (!$canUploadLessonMedia) {
      openLimitReachedPrompt(null);
      return;
    }

    const rejectedFiles = queue.add(files, lessonId);

    if (rejectedFiles.length > 0) {
      snackbar.error($t(`${keyPrefix}.file_type_error`));
    }
  }

  function handleFileRejected(opts: { reason: FileRejectedReason; file: File }) {
    if (opts.reason === 'Maximum file size exceeded') {
      snackbar.error($t(`${keyPrefix}.file_size_error`, { size: formatFileSize(maxDocumentSize) }));
    } else if (opts.reason === 'Maximum files uploaded') {
      snackbar.error($t(`${keyPrefix}.max_files_error`, { count: MAX_DOCUMENT_UPLOAD_FILES }));
    } else if (opts.reason === 'File type not allowed') {
      snackbar.error($t(`${keyPrefix}.file_type_error`));
    } else {
      snackbar.error($t(`${keyPrefix}.upload_error`));
    }
  }
</script>

{#snippet uploadPanel()}
  <div class="flex min-h-0 flex-1 flex-col gap-4">
    <UpgradeBanner onClick={() => ($lessonDocUpload.isModalOpen = false)}>
      {$t(`${keyPrefix}.upgrade`)}
    </UpgradeBanner>

    {#if queue.items.length === 0}
      <div class={['flex flex-1 flex-col', isDisabled && 'pointer-events-none opacity-50']}>
        <FileDropZone.Root
          accept={acceptAttribute}
          maxFiles={MAX_DOCUMENT_UPLOAD_FILES}
          fileCount={queue.items.length}
          maxFileSize={maxDocumentSize}
          onUpload={handleFilesUpload}
          onFileRejected={handleFileRejected}
        >
          <FileDropZone.Trigger
            class="flex-1"
            label={$t(`${keyPrefix}.drag_drop`)}
            formatMaxFiles={() => $t(`${keyPrefix}.upload_description`)}
            formatMaxFilesAndSize={(size) => $t(`${keyPrefix}.up_to_size_each`, { size })}
          />
        </FileDropZone.Root>
      </div>
    {:else}
      <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {#each queue.items as item (item.id)}
          <UploadFileCard
            name={item.file.name}
            size={item.file.size}
            status={item.status}
            progress={item.progress}
            errorMessage={item.errorMessage ?? $t(`${keyPrefix}.upload_error`)}
            labels={cardLabels}
            onRemove={() => queue.remove(item.id)}
            onRetry={() => queue.retry(item.id)}
          />
        {/each}
      </div>
    {/if}

    {#if queue.allDone}
      <div class="mt-auto flex justify-end">
        <Button onclick={() => handleOpenChange(false)}>{$t(`${keyPrefix}.finish`)}</Button>
      </div>
    {/if}
  </div>
{/snippet}

<MediaModal
  open={$lessonDocUpload.isModalOpen}
  title={$t(`${keyPrefix}.upload_title`)}
  subtitle={$t(subtitleKey)}
  locked={queue.isUploading}
  testId="lesson-document-modal"
  onOpenChange={handleOpenChange}
>
  <div class="flex min-h-0 flex-1 flex-col gap-5">
    {#if lessonId}
      <Tabs.Root bind:value={currentTab} class="min-h-0 flex-1 gap-5">
        <Tabs.List class="h-auto flex-wrap justify-start">
          <Tabs.Trigger
            value="upload"
            disabled={queue.isUploading && currentTab !== 'upload'}
            class="flex-none px-3 py-1.5"
          >
            <UploadIcon class="custom text-blue-600" />
            {$t('media_manager.upload.add_media.tabs.upload')}
          </Tabs.Trigger>
          <Tabs.Trigger
            value="library"
            disabled={queue.isUploading && currentTab !== 'library'}
            class="flex-none px-3 py-1.5"
          >
            <LibraryIcon class="custom text-green-600" />
            {$t('media_manager.upload.add_media.tabs.library')}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="upload" class="flex min-h-0 flex-col">
          {@render uploadPanel()}
        </Tabs.Content>
        <Tabs.Content value="library" class="flex min-h-0 flex-col">
          <LibraryDocument {lessonId} />
        </Tabs.Content>
      </Tabs.Root>
    {:else}
      {@render uploadPanel()}
    {/if}
  </div>
</MediaModal>

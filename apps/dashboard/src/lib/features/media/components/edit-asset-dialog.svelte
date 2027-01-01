<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as FileDropZone from '@cio/ui/custom/file-drop-zone';
  import type { FileRejectedReason } from '@cio/ui/custom/file-drop-zone';
  import { InputField } from '@cio/ui/custom/input-field';
  import * as Select from '@cio/ui/base/select';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';

  import type { TAssetUpdate } from '@cio/utils/validation/assets';
  import { isVideoMakerAsset, type OrganizationAsset } from '$features/media/utils';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { uploadImage } from '$lib/utils/services/upload';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import { EllipsisVerticalIcon, Upload } from '@lucide/svelte';

  interface Props {
    open?: boolean;
    asset?: OrganizationAsset | null;
    isSaving?: boolean;
    /** Hide the Active/Archived control where archiving would pull the asset out from under the caller. */
    showStatus?: boolean;
    onSave?: (fields: TAssetUpdate) => Promise<void> | void;
  }

  type AssetStatusValue = 'active' | 'archived';
  /** The Select's own bound value. `''` means "untouched failed asset" — distinct from both real
   * options, so that clicking either one (Active included) always counts as a genuine change. */
  type AssetStatusSelectValue = AssetStatusValue | '';

  const uploadLimits = getResolvedUploadLimits();
  const thumbnailMaxSize = uploadLimits.thumbnailBytes;

  let {
    open = $bindable(false),
    asset = null,
    isSaving = false,
    showStatus = true,
    onSave = async () => {}
  }: Props = $props();

  let isThumbnailUploading = $state(false);
  let thumbnailFileInput = $state<HTMLInputElement>();
  let title = $state('');
  let description = $state('');
  let thumbnailUrl = $state('');
  let status = $state<AssetStatusSelectValue>('');
  let statusTouched = $state(false);

  const hasOwnThumbnail = $derived(asset !== null && !isVideoMakerAsset(asset));
  const canSubmit = $derived(Boolean(asset) && !isSaving && !isThumbnailUploading);
  const canChangeStatus = $derived(
    asset?.status === 'active' || asset?.status === 'archived' || asset?.status === 'failed'
  );

  function setFormValues(nextAsset: OrganizationAsset | null) {
    title = nextAsset?.title ?? '';
    description = nextAsset?.description ?? '';
    thumbnailUrl = nextAsset?.thumbnailUrl ?? '';
    status = nextAsset?.status === 'archived' ? 'archived' : nextAsset?.status === 'active' ? 'active' : '';
    statusTouched = false;
  }

  function handleStatusChange(value: string) {
    status = value as AssetStatusValue;
    statusTouched = true;
  }

  function resetForm() {
    setFormValues(asset);
    isThumbnailUploading = false;
  }

  $effect(() => {
    if (!open) {
      return;
    }

    setFormValues(asset);
  });

  async function saveAsset() {
    if (!asset) {
      return;
    }

    // True only when `status` is guaranteed a real value: either the asset opened as active/archived
    // (never the '' sentinel), or the teacher actually picked one via handleStatusChange.
    const sendStatus = canChangeStatus && (asset.status !== 'failed' || statusTouched);

    await onSave({
      title: title.trim() || undefined,
      description: description.trim() || undefined,
      thumbnailUrl: hasOwnThumbnail ? thumbnailUrl.trim() || undefined : undefined,
      status: sendStatus ? (status as AssetStatusValue) : undefined
    });
  }

  async function handleThumbnailFilesUpload(files: File[]) {
    const file = files[0];
    if (!file) {
      return;
    }

    isThumbnailUploading = true;
    try {
      const uploadedUrl = await uploadImage(file);
      thumbnailUrl = uploadedUrl;
      snackbar.success('snackbar.media_manager.thumbnail_uploaded');
    } catch {
      snackbar.error('snackbar.media_manager.thumbnail_upload_failed');
    } finally {
      isThumbnailUploading = false;
    }
  }

  function handleThumbnailRejected({ reason }: { reason: FileRejectedReason }) {
    if (reason === 'Maximum file size exceeded') {
      snackbar.error('snackbar.media_manager.thumbnail_too_large');
      return;
    }

    snackbar.error('snackbar.media_manager.thumbnail_invalid');
  }

  function openThumbnailFilePicker() {
    if (isThumbnailUploading) {
      return;
    }

    thumbnailFileInput?.click();
  }

  function handleThumbnailFileSelected(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const selectedFile = input.files?.[0];
    input.value = '';

    if (!selectedFile) {
      return;
    }

    if (selectedFile.size > thumbnailMaxSize) {
      handleThumbnailRejected({ reason: 'Maximum file size exceeded' });
      return;
    }

    if (!selectedFile.type.startsWith('image/')) {
      handleThumbnailRejected({ reason: 'File type not allowed' });
      return;
    }

    void handleThumbnailFilesUpload([selectedFile]);
  }
</script>

<Dialog.Root
  bind:open
  onOpenChange={(isOpen) => {
    if (!isOpen) {
      resetForm();
    }
  }}
>
  <Dialog.Content class="max-h-[60vh] w-[95%] max-w-2xl overflow-y-auto">
    <input
      bind:this={thumbnailFileInput}
      type="file"
      accept={FileDropZone.ACCEPT_IMAGE}
      class="hidden"
      onchange={handleThumbnailFileSelected}
    />

    <Dialog.Header>
      <Dialog.Title>{$t('media_manager.edit.title')}</Dialog.Title>
      <Dialog.Description>{$t('media_manager.edit.description')}</Dialog.Description>
    </Dialog.Header>

    {#if asset}
      <div class="space-y-4 p-1">
        <InputField label={$t('media_manager.form.file_name')} bind:value={title} />
        <TextareaField
          label={$t('media_manager.form.description')}
          bind:value={description}
          rows={3}
          placeholder={$t('media_manager.form.description_placeholder')}
        />

        {#if hasOwnThumbnail && !thumbnailUrl}
          <div class="space-y-2">
            <p class="text-sm font-medium">{$t('media_manager.form.thumbnail_upload')}</p>
            <div class={isThumbnailUploading ? 'pointer-events-none opacity-50' : ''}>
              <FileDropZone.Root
                accept={FileDropZone.ACCEPT_IMAGE}
                maxFiles={1}
                fileCount={0}
                maxFileSize={thumbnailMaxSize}
                onUpload={handleThumbnailFilesUpload}
                onFileRejected={handleThumbnailRejected}
              >
                <FileDropZone.Trigger
                  label={$t('media_manager.form.thumbnail_drop_label')}
                  formatMaxSize={() => $t('media_manager.form.thumbnail_drop_size')}
                />
              </FileDropZone.Root>
            </div>
          </div>
        {/if}

        {#if hasOwnThumbnail && thumbnailUrl}
          <p class="text-sm font-medium">{$t('media_manager.form.thumbnail_upload')}</p>
          <div class="group relative w-fit rounded-md border p-3">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger
                class="absolute top-3 right-3 z-40 flex items-center justify-center opacity-0 transition-all delay-150 duration-200 ease-in-out group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                onclick={(event) => event.stopPropagation()}
              >
                {#snippet child({ props })}
                  <Button
                    {...props}
                    variant="secondary"
                    size="sm"
                    aria-label={$t('media_manager.form.thumbnail_upload')}
                  >
                    <EllipsisVerticalIcon size={16} />
                  </Button>
                {/snippet}
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end" onclick={(event) => event.stopPropagation()}>
                <DropdownMenu.Item disabled={isThumbnailUploading} onclick={openThumbnailFilePicker}>
                  <span class="flex items-center gap-2">
                    <Upload size={14} />
                    {$t('media_manager.provider.upload')}
                  </span>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
            <p class="ui:text-muted-foreground mb-2 text-xs">{$t('media_manager.form.thumbnail_preview')}</p>
            <img
              src={thumbnailUrl}
              alt={$t('media_manager.form.thumbnail_alt')}
              class="max-h-40 w-auto rounded object-cover"
            />
          </div>
        {/if}

        {#if showStatus && canChangeStatus}
          <div class="space-y-2">
            <p class="text-sm font-medium">{$t('media_manager.form.status')}</p>
            <Select.Root type="single" bind:value={status} onValueChange={handleStatusChange}>
              <Select.Trigger class="w-full">
                <p>
                  {asset?.status === 'failed' && !statusTouched
                    ? $t('media_manager.status.failed')
                    : $t(`media_manager.status.${status}`)}
                </p>
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="active">{$t('media_manager.status.active')}</Select.Item>
                <Select.Item value="archived">{$t('media_manager.status.archived')}</Select.Item>
              </Select.Content>
            </Select.Root>
          </div>
        {/if}
      </div>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>
        {$t('media_manager.edit.cancel')}
      </Button>
      <Button onclick={saveAsset} loading={isSaving} disabled={!canSubmit}>
        {$t('media_manager.edit.save')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

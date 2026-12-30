<script lang="ts">
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as Item from '@cio/ui/base/item';
  import { Spinner } from '@cio/ui/base/spinner';

  import BookPlusIcon from '@lucide/svelte/icons/book-plus';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import ImageIcon from '@lucide/svelte/icons/image';
  import LinkIcon from '@lucide/svelte/icons/link';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import SquarePlayIcon from '@lucide/svelte/icons/square-play';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';

  import { t } from '$lib/utils/functions/translations';
  import {
    formatBytes,
    formatUsageDate,
    getAssetDisplayName,
    getKindIcon,
    isUnfinishedVideoUpload,
    isVideoMakerAsset,
    type OrganizationAsset
  } from '$features/media/utils';
  import { Tooltip } from '@cio/ui';
  import { formatVideoDuration } from '$features/course/components/lesson/video/video-card-utils';

  interface Props {
    asset: OrganizationAsset;
    downloadingAssetId?: string | null;
    selectable?: boolean;
    selected?: boolean;
    selectDisabled?: boolean;
    scormModuleCount?: number | null;
    scormReady?: boolean;
    onEdit?: (asset: OrganizationAsset) => void;
    onOpenStudio?: (asset: OrganizationAsset) => void;
    onUsage?: (asset: OrganizationAsset) => void;
    onDownload?: (asset: OrganizationAsset) => void;
    onManageThumbnails?: (asset: OrganizationAsset) => void;
    /** Left out for someone who may not delete media, which hides the action. */
    onDelete?: (asset: OrganizationAsset) => void;
    onToggleSelect?: (asset: OrganizationAsset) => void;
    onCreateCourse?: (asset: OrganizationAsset) => void;
  }

  let {
    asset,
    downloadingAssetId = null,
    selectable = false,
    selected = false,
    selectDisabled = false,
    scormModuleCount = null,
    scormReady = false,
    onEdit = () => {},
    onOpenStudio = () => {},
    onUsage = () => {},
    onDownload = () => {},
    onManageThumbnails = () => {},
    onDelete,
    onToggleSelect = () => {},
    onCreateCourse = () => {}
  }: Props = $props();

  const isScorm = $derived(asset.kind === 'scorm');
  const isVideoMaker = $derived(isVideoMakerAsset(asset));

  function handleSelect() {
    if (selectable && !selectDisabled) onToggleSelect(asset);
    else if (isVideoMaker) onOpenStudio(asset);
    else onEdit(asset);
  }
</script>

<Item.Root
  variant="outline"
  class="group relative w-full! max-w-75 cursor-pointer p-4!"
  onclick={handleSelect}
  onkeydown={(event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleSelect();
    }
  }}
>
  {#if selectable}
    <div class="absolute top-3 left-3 z-40" onclick={(event) => event.stopPropagation()}>
      <Checkbox
        checked={selected}
        disabled={selectDisabled}
        onCheckedChange={() => onToggleSelect(asset)}
        aria-label={$t('media_manager.scorm.select_package', { title: getAssetDisplayName(asset) })}
      />
    </div>
  {/if}
  <Item.Header>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        class="absolute top-3 right-3 z-40 flex items-center justify-center opacity-0 transition-all delay-150 duration-200 ease-in-out group-hover:opacity-100 data-[state=open]:opacity-100"
        onclick={(event) => event.stopPropagation()}
      >
        <Button variant="outline" size="icon">
          <EllipsisVerticalIcon size={16} />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" onclick={(event) => event.stopPropagation()}>
        {#if isVideoMaker}
          <DropdownMenu.Item onclick={() => onOpenStudio(asset)}>
            <span class="flex items-center gap-2">
              <SquarePlayIcon size={14} />
              {$t('media_manager.actions.open_studio')}
            </span>
          </DropdownMenu.Item>
        {/if}
        <DropdownMenu.Item onclick={() => onEdit(asset)}>
          <span class="flex items-center gap-2">
            <PencilIcon size={14} />
            {$t(isVideoMaker ? 'media_manager.actions.edit_details' : 'media_manager.actions.edit')}
          </span>
        </DropdownMenu.Item>
        {#if asset.kind === 'video' && !isVideoMaker}
          <DropdownMenu.Item onclick={() => onManageThumbnails(asset)}>
            <span class="flex items-center gap-2">
              <ImageIcon size={14} />
              {$t('media_manager.actions.manage_thumbnails')}
            </span>
          </DropdownMenu.Item>
        {/if}
        <DropdownMenu.Item onclick={() => onUsage(asset)}>
          <span class="flex items-center gap-2">
            <LinkIcon size={14} />
            {$t('media_manager.actions.where_used')}
          </span>
        </DropdownMenu.Item>
        {#if isScorm}
          <DropdownMenu.Item onclick={() => onCreateCourse(asset)} disabled={!scormReady}>
            <span class="flex items-center gap-2">
              <BookPlusIcon size={14} />
              {$t('media_manager.actions.create_course_from_package')}
            </span>
          </DropdownMenu.Item>
        {/if}
        {#if !isVideoMaker}
          <DropdownMenu.Item onclick={() => onDownload(asset)} disabled={downloadingAssetId === asset.id}>
            <span class="flex items-center gap-2">
              <DownloadIcon size={14} />
              {$t('media_manager.actions.download')}
            </span>
          </DropdownMenu.Item>
        {/if}
        {#if onDelete}
          <DropdownMenu.Separator />
          <DropdownMenu.Item variant="destructive" onclick={() => onDelete(asset)}>
            <span class="flex items-center gap-2">
              <Trash2Icon size={14} />
              {$t('media_manager.actions.delete')}
            </span>
          </DropdownMenu.Item>
        {/if}
      </DropdownMenu.Content>
    </DropdownMenu.Root>

    <div class="ui:bg-muted/40 flex h-36 w-full items-center justify-center overflow-hidden rounded-md border">
      {#if asset.thumbnailUrl}
        <img src={asset.thumbnailUrl} alt={$t('media_manager.form.thumbnail_alt')} class="h-full w-full object-cover" />
      {:else}
        {@const KindIcon = getKindIcon(asset.kind)}
        <div class="ui:text-muted-foreground flex flex-col items-center gap-2">
          <KindIcon class="size-8" />
          <p class="text-xs">{$t(`media_manager.kind.${asset.kind}`)}</p>
        </div>
      {/if}
    </div>
  </Item.Header>

  <Item.Content>
    <Tooltip.Provider>
      <Tooltip.Root>
        <Tooltip.Trigger>
          <div class="min-w-0 flex-1">
            <Item.Title class="line-clamp-1 w-full!">
              <span class="max-w-64 text-base! break-all">{getAssetDisplayName(asset)}</span>
            </Item.Title>
          </div>
        </Tooltip.Trigger>
        <Tooltip.Content
          side="top"
          sideOffset={4}
          class="max-w-[min(24rem,calc(100vw_-_2rem))] text-wrap! wrap-anywhere"
        >
          {getAssetDisplayName(asset)}
        </Tooltip.Content>
      </Tooltip.Root>
    </Tooltip.Provider>

    <div class="mt-3 flex flex-wrap gap-2">
      <Badge variant="outline">{$t(`media_manager.kind.${asset.kind}`)}</Badge>
      {#if isVideoMaker}
        <Badge variant="outline">
          <SquarePlayIcon class="custom ui:text-primary" />
          {$t('media_manager.provider.video_maker')}
        </Badge>
      {:else}
        <Badge variant="outline">{$t(`media_manager.provider.${asset.provider}`)}</Badge>
      {/if}
      {#if isUnfinishedVideoUpload(asset)}
        <Badge variant="warning">{$t('media_manager.status.upload_not_finished')}</Badge>
      {:else if asset.videoMaker?.isBeingMade}
        <Badge variant="secondary">
          <Spinner />
          {$t('lesson_video.button.being_made')}
        </Badge>
      {:else if asset.videoMaker?.status === 'draft'}
        <Badge variant="secondary">{$t('lesson_video.badge.draft')}</Badge>
      {:else if asset.videoMaker?.status === 'not_made'}
        <Badge variant="warning">{$t('media_manager.video_maker.not_made')}</Badge>
      {:else if asset.status === 'failed'}
        <Badge variant="destructive">{$t('media_manager.status.failed')}</Badge>
      {:else}
        <Badge variant="outline">{$t(`media_manager.status.${asset.status}`)}</Badge>
      {/if}
      {#if isScorm && scormModuleCount !== null}
        <Badge variant="outline">
          {$t('media_manager.scorm.modules_count', { count: scormModuleCount })}
        </Badge>
      {/if}
    </div>

    <div class="mt-4 grid grid-cols-2 gap-3 text-sm">
      <div>
        {#if isVideoMaker}
          <p class="ui:text-muted-foreground text-xs uppercase">{$t('media_manager.table.length')}</p>
          <p class="font-medium">{formatVideoDuration(asset.durationSeconds) ?? '–'}</p>
        {:else}
          <p class="ui:text-muted-foreground text-xs uppercase">{$t('media_manager.table.size')}</p>
          <p class="font-medium">{formatBytes(asset.byteSize)}</p>
        {/if}
      </div>
      <div>
        <p class="ui:text-muted-foreground text-xs uppercase">{$t('media_manager.table.updated_at')}</p>
        <p class="font-medium">{formatUsageDate(asset.updatedAt)}</p>
      </div>
    </div>
  </Item.Content>
</Item.Root>

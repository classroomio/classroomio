<script lang="ts">
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import type { LessonVideoStudioControls } from '$features/lesson-video/utils/types';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    studio: LessonVideoStudioControls;
    language: string;
    /** The video the card shows, so a newer one made meanwhile is not opened or published in its place. */
    videoId?: string;
    /** Absent while the block has no video, which leaves nothing to replace or publish. */
    status?: 'draft' | 'published';
  }

  let { studio, language, videoId, status }: Props = $props();
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger>
    {#snippet child({ props })}
      <IconButton
        {...props}
        variant="ghost"
        class="-mt-0.5 -mr-1"
        aria-label={$t('course.navItem.lessons.materials.tabs.video.simple_card.menu_aria')}
      >
        <EllipsisVerticalIcon size={16} />
      </IconButton>
    {/snippet}
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="end">
    <DropdownMenu.Item onclick={() => studio.openVideo(language, videoId)}>
      <span class="flex items-center gap-2">
        <PencilIcon size={14} />
        {$t('lesson_video.action.edit')}
      </span>
    </DropdownMenu.Item>
    {#if status}
      <DropdownMenu.Item onclick={() => studio.askToRegenerate(language, videoId)}>
        <span class="flex items-center gap-2">
          <RefreshCwIcon size={14} />
          {$t('lesson_video.action.regenerate')}
        </span>
      </DropdownMenu.Item>
    {/if}
    {#if status === 'draft'}
      <DropdownMenu.Item onclick={() => void studio.changePublished(language, 'approve', videoId)}>
        <span class="flex items-center gap-2">
          <EyeIcon size={14} />
          {$t('lesson_video.action.publish')}
        </span>
      </DropdownMenu.Item>
    {:else if status === 'published'}
      <DropdownMenu.Item onclick={() => void studio.changePublished(language, 'unpublish', videoId)}>
        <span class="flex items-center gap-2">
          <EyeOffIcon size={14} />
          {$t('lesson_video.action.unpublish')}
        </span>
      </DropdownMenu.Item>
    {/if}
  </DropdownMenu.Content>
</DropdownMenu.Root>

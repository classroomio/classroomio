<script lang="ts">
  import type { Snippet } from 'svelte';
  import * as Tabs from '@cio/ui/base/tabs';
  import { MediaPanelHeader } from '@cio/ui/custom/media-modal';
  import ZapIcon from '@lucide/svelte/icons/zap';

  import { ADD_MEDIA_LINK_PROVIDERS, ADD_MEDIA_VIDEO_SUBTITLE_KEYS, ADD_MEDIA_VIDEO_TABS } from '$features/media/utils';
  import type { AddMediaVideoTab } from '$features/media/utils';
  import { t } from '$lib/utils/functions/translations';
  import { canUploadLessonMedia } from '$lib/utils/store/org';

  import MediaLinkForm from './media-link-form.svelte';

  interface Props {
    /** Shows a header with the current tab's subtitle. Leave it out when the dialog title already names the kind. */
    title?: string;
    tab?: string;
    upload: Snippet;
    /** Shown as a Library tab when given. */
    library?: Snippet;
    /** Shown as a Google Drive tab when given. */
    googleDrive?: Snippet;
    lessonId?: string;
    single?: boolean;
    /** Keeps the current tab while an upload runs. */
    locked?: boolean;
    /** `isFormOpen` is false when the link form was closed during the save. */
    onLinkAdded: (isFormOpen: boolean) => void;
  }

  let {
    title,
    tab = $bindable('upload'),
    upload,
    library,
    googleDrive,
    lessonId = '',
    single = false,
    locked = false,
    onLinkAdded
  }: Props = $props();

  const tabs = $derived(
    ADD_MEDIA_VIDEO_TABS.filter(
      (item) => (item.value !== 'library' || library) && (item.value !== 'google_drive' || googleDrive)
    )
  );
  const subtitle = $derived($t(ADD_MEDIA_VIDEO_SUBTITLE_KEYS[tab as AddMediaVideoTab]));
</script>

<div class="flex min-h-0 flex-1 flex-col gap-5">
  {#if title}
    <MediaPanelHeader {title} {subtitle} />
  {/if}

  <Tabs.Root bind:value={tab} class="min-h-0 flex-1 gap-5">
    <Tabs.List class="h-auto flex-wrap justify-start">
      {#each tabs as item (item.value)}
        <Tabs.Trigger value={item.value} disabled={locked && tab !== item.value} class="flex-none px-3 py-1.5">
          {#if !$canUploadLessonMedia && item.value === 'upload'}
            <ZapIcon class="filled" />
          {:else}
            <item.icon class={item.iconClass} />
          {/if}
          {$t(item.title)}
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
    <Tabs.Content value="upload" class="flex min-h-0 flex-col">
      {@render upload()}
    </Tabs.Content>
    {#each ADD_MEDIA_LINK_PROVIDERS as provider (provider)}
      <Tabs.Content value={provider} class="flex min-h-0 flex-col">
        <MediaLinkForm {provider} {lessonId} {single} onAdded={onLinkAdded} />
      </Tabs.Content>
    {/each}
    {#if library}
      <Tabs.Content value="library" class="flex min-h-0 flex-col">
        {@render library()}
      </Tabs.Content>
    {/if}
    {#if googleDrive}
      <Tabs.Content value="google_drive" class="flex min-h-0 flex-col">
        {@render googleDrive()}
      </Tabs.Content>
    {/if}
  </Tabs.Root>
</div>

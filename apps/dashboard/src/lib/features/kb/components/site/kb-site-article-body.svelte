<script lang="ts">
  import { injectHeadingIds } from '@cio/ui';
  import BlockReader from '$features/block/components/block-reader.svelte';
  import type { BlockVideoPlayerProps, BlockViewHost, BlockViewModel } from '$features/block/utils/types';
  import PublicBlockVideoPlayer from '$features/course/components/public/public-block-video-player.svelte';
  import {
    DEFAULT_READING_DENSITY,
    getReadingDensitySpacingClass
  } from '$features/course/utils/lesson-reading-density';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';
  import KbPageBlockSurface from '../kb-page-block-surface.svelte';
  import type { PublicKbPage } from '../../utils/types';

  type Props = {
    kbPage: PublicKbPage;
  };

  let { kbPage }: Props = $props();

  const spacingClass = getReadingDensitySpacingClass(DEFAULT_READING_DENSITY);
  const blockHost: BlockViewHost = { videoPlayer: publicVideoPlayer };

  const blocks = $derived.by((): BlockViewModel[] => {
    const usedHeadingIds = new Set<string>();

    return kbPage.blocks.map(
      (block) =>
        ({
          id: block.id,
          type: block.type,
          data: block.data,
          content: block.content ? injectHeadingIds(block.content, usedHeadingIds).html : ''
        }) as BlockViewModel
    );
  });
</script>

{#snippet publicVideoPlayer({ block }: BlockVideoPlayerProps)}
  <PublicBlockVideoPlayer
    {block}
    fallbackTitle={kbPage.title}
    resolveHlsUrl={(link) => link}
    onBeforeHlsLoad={async () => {}}
  />
{/snippet}

<p class="text-xs text-[var(--landing-fg-muted)]">
  {$t('kb.public.updated', { time: calDateDiff(kbPage.updatedAt) })}
  {#if kbPage.ownerFullname}
    <span aria-hidden="true">·</span>
    {$t('kb.public.by', { name: kbPage.ownerFullname })}
  {/if}
</p>

<div class="mt-8">
  <KbPageBlockSurface>
    <BlockReader
      {blocks}
      host={blockHost}
      {spacingClass}
      showRail={false}
      emptyTitle={$t('kb.public.empty_title')}
      emptyDescription={$t('kb.public.empty_description')}
    />
  </KbPageBlockSurface>
</div>

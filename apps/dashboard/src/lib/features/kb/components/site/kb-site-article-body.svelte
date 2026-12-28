<script lang="ts">
  import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
  import LockIcon from '@lucide/svelte/icons/lock';
  import type { TKbSiteFeatures } from '@cio/utils/validation/kb';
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
  import { kbVerificationState } from '../../utils/kb-space-utils';
  import KbSiteFeedback from './kb-site-feedback.svelte';
  import KbSiteLearnCard from './kb-site-learn-card.svelte';
  import { afterNavigate } from '$app/navigation';
  import KbHeadingCopyLink from '../kb-heading-copy-link.svelte';
  import { revealLocationKbHeading } from '../../utils/kb-heading-anchor-dom';

  type Props = {
    kbPage: PublicKbPage;
    blocks: PublicKbPage['blocks'];
    siteName: string;
    features: TKbSiteFeatures;
    membersOnly?: boolean;
    preview?: boolean;
  };

  let { kbPage, blocks, siteName, features, membersOnly = false, preview = false }: Props = $props();

  const spacingClass = getReadingDensitySpacingClass(DEFAULT_READING_DENSITY);
  const blockHost: BlockViewHost = { videoPlayer: publicVideoPlayer };
  const viewBlocks = $derived(blocks.map((block) => ({ ...block, content: block.content ?? '' }) as BlockViewModel));
  const verifiedByName = $derived(
    kbVerificationState(kbPage.verifiedUntil).state === 'verified' ? kbPage.verifiedByFullname : null
  );
  const relatedCourse = $derived(features.relatedCourses ? (kbPage.relatedCourses[0] ?? null) : null);

  let articleEl = $state<HTMLElement | null>(null);
  let stopRevealing = () => {};

  function revealSection() {
    stopRevealing();
    if (articleEl) stopRevealing = revealLocationKbHeading(articleEl);
  }

  afterNavigate(revealSection);

  $effect(() => {
    window.addEventListener('hashchange', revealSection);

    return () => {
      window.removeEventListener('hashchange', revealSection);
      stopRevealing();
    };
  });

  function sectionUrl(anchor: string) {
    const url = new URL(window.location.href);
    url.hash = anchor;

    return url.href;
  }
</script>

{#snippet publicVideoPlayer({ block }: BlockVideoPlayerProps)}
  <PublicBlockVideoPlayer
    {block}
    fallbackTitle={kbPage.title}
    resolveHlsUrl={(link) => link}
    onBeforeHlsLoad={async () => {}}
  />
{/snippet}

{#if features.showUpdated || membersOnly}
  <p class="flex flex-wrap items-center gap-x-1.5 text-[13px] text-[var(--landing-fg-muted)]">
    {#if membersOnly}
      <span class="inline-flex items-center gap-1">
        <LockIcon class="custom size-3.5" />
        {$t('kb.site.members.members_only')}
      </span>
      {#if features.showUpdated}<span aria-hidden="true">·</span>{/if}
    {/if}
    {#if features.showUpdated}
      {$t('kb.public.updated', { time: calDateDiff(kbPage.updatedAt) })}
      {#if verifiedByName}
        <span aria-hidden="true">·</span>
        <span class="inline-flex items-center gap-1">
          <BadgeCheckIcon class="custom size-3.5" />
          {$t('kb.site.verified_by', { name: verifiedByName })}
        </span>
      {:else if kbPage.ownerFullname}
        <span aria-hidden="true">·</span>
        {$t('kb.public.by', { name: kbPage.ownerFullname })}
      {/if}
    {/if}
  </p>
{/if}

<div class="kb-site-article mt-5" bind:this={articleEl}>
  <KbPageBlockSurface>
    <BlockReader
      blocks={viewBlocks}
      host={blockHost}
      {spacingClass}
      showRail={false}
      emptyTitle={$t('kb.public.empty_title')}
      emptyDescription={$t('kb.public.empty_description')}
    />
  </KbPageBlockSurface>
</div>

{#if !preview}
  <KbHeadingCopyLink root={articleEl} buildUrl={sectionUrl} />
{/if}

{#if relatedCourse}
  <KbSiteLearnCard course={relatedCourse} />
{/if}

<KbSiteFeedback {siteName} kbPageId={kbPage.id} kbPageSlug={kbPage.slug} {preview} />

<style>
  .kb-site-article :global(.lesson-note.prose) {
    font-size: 1rem;
    line-height: 1.65;
    color: var(--landing-fg);
  }

  .kb-site-article :global(.lesson-note.prose :is(p, li, blockquote)) {
    line-height: 1.65;
  }

  .kb-site-article :global(.lesson-note.prose p) {
    margin-bottom: 0.75em;
  }

  .kb-site-article :global(.lesson-note.prose :is(h1, h2, h3, h4)) {
    margin-top: 1.6em;
    margin-bottom: 0.45em;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--landing-fg);
    scroll-margin-top: 5rem;
  }

  .kb-site-article :global(.lesson-note.prose h1) {
    font-size: 1.5rem;
  }

  .kb-site-article :global(.lesson-note.prose h2) {
    font-size: 1.375rem;
  }

  .kb-site-article :global(.lesson-note.prose h3) {
    font-size: 1.125rem;
  }

  .kb-site-article :global(.lesson-note.prose h4) {
    font-size: 1rem;
  }

  .kb-site-article :global(.lesson-note.prose :is(ul, ol)) {
    margin-bottom: 0.75em;
  }

  .kb-site-article :global(.lesson-note.prose li) {
    margin-bottom: 0.3em;
  }

  .kb-site-article :global(.lesson-note.prose li > p) {
    margin-bottom: 0;
  }

  .kb-site-article :global(.lesson-note.prose > :first-child) {
    margin-top: 0;
  }
</style>

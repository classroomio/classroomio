<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../tools';
  import { SafeHtmlContent } from '../safe-html-content';
  import { MediaPlayer, type HlsCookieGrant } from '../media-player';
  import { PageOutline } from '../page-outline';
  import { injectHeadingIds, withPageTitle } from '../page-outline/heading-utils';
  import Callout from './callout.svelte';
  import ContentFooterNav from './content-footer-nav.svelte';
  import type { PublicCourseCalloutAnimation, PublicCourseCalloutData, PublicLessonViewData } from './types';

  interface Props {
    lesson: PublicLessonViewData;
    /** Shown in the player captions menu; supplied by the host app (`$t(...)`) — see authenticated `lesson-video-player`. */
    videoCaptionsLabel: string;
    /**
     * For HLS videos. Host app provides a callback that mints the public
     * HLS cookie via `POST /org-site/course/.../hls-cookie`. The shared
     * media player invokes it before hls.js loads the manifest, before the
     * cookie expires, after a playlist or segment is rejected as unauthorized, and when
     * the learner clicks "Reload playback".
     */
    onBeforeHlsLoad?: () => Promise<HlsCookieGrant | void>;
    /**
     * Resolves a relative HLS URL (e.g. `/hls/{assetId}/master.m3u8`) into
     * an absolute URL the browser can fetch. Host app passes a resolver
     * that knows the API base URL (typically built from the typed client).
     */
    resolveHlsUrl?: (link: string) => string;
    /**
     * Strings shown on the player's reload-after-failure surface. Defaults
     * are English; host app should localise via `$t(...)` keys.
     */
    playbackErrorLabel?: string;
    playbackReloadLabel?: string;
    callout?: PublicCourseCalloutData | null;
    calloutAnimation?: PublicCourseCalloutAnimation;
    /** Shown in place of an unreleased item when there is no callout. Defaults are English. */
    notReleasedTitle?: string;
    notReleasedDescription?: string;
    /** Actions rendered beside the lesson title (e.g. Copy Page, Share). */
    titleActions?: Snippet;
    /** Replaces the default video and body with host-rendered lesson content, such as its blocks. */
    content?: Snippet;
    /** Actions rendered under the page outline (copy, share, open in chat). */
    outlineActions?: Snippet;
    outlineLabel?: string;
    class?: string;
    id?: string;
  }

  let {
    lesson,
    videoCaptionsLabel,
    onBeforeHlsLoad,
    resolveHlsUrl,
    playbackErrorLabel,
    playbackReloadLabel,
    callout = null,
    calloutAnimation,
    notReleasedTitle,
    notReleasedDescription,
    titleActions,
    content,
    outlineActions,
    outlineLabel = 'On this page',
    class: className,
    id
  }: Props = $props();

  const isHls = $derived(Boolean(lesson.video?.hls));
  const playbackUrl = $derived.by(() => {
    if (!lesson.video) return '';
    if (isHls && resolveHlsUrl) return resolveHlsUrl(lesson.video.link);
    return lesson.video.link;
  });

  const resolvedCalloutAnimation = $derived<PublicCourseCalloutAnimation>(
    calloutAnimation ?? callout?.animation ?? 'waves'
  );

  const captionTracks = $derived.by(() => {
    const transcript = lesson.video?.transcript;

    if (!transcript?.vttUrl) {
      return [];
    }

    return [
      {
        kind: 'captions' as const,
        src: transcript.vttUrl,
        srclang: transcript.language,
        label: videoCaptionsLabel,
        default: false
      }
    ];
  });

  const injectedBody = $derived(injectHeadingIds(lesson.body ?? ''));
  const outlineItems = $derived(withPageTitle(lesson.title, injectedBody.items));
  const titleId = $derived(outlineItems[0]?.id);
</script>

<!--
  Public lesson page. Width / spacing intentionally mirrors the authenticated
  lesson view (see `apps/dashboard/src/lib/features/course/pages/lesson.svelte`)
  so creators see the same content layout whether they're logged in or sharing
  a public link. The `prose` class (no `ui:` prefix) hooks into the dashboard's
  app.css typography rules.
-->
<div {id} class={cn('ui:flex ui:w-full', className)}>
  <div class="ui:min-w-0 ui:flex-1">
    <div class="ui:mx-auto ui:w-full ui:max-w-3xl ui:px-4 ui:py-8 ui:sm:px-6 ui:lg:py-10">
      {#if !lesson.isUnlocked}
        <Callout
          variant="full"
          {callout}
          animation={resolvedCalloutAnimation}
          lockedFallbackTitle={notReleasedTitle}
          lockedFallbackDescription={notReleasedDescription}
        />
      {:else}
        {#if lesson.sectionTitle}
          <div class="ui:text-xs ui:font-medium ui:uppercase ui:tracking-wide ui:text-muted-foreground">
            {lesson.sectionTitle}
          </div>
        {/if}

        <div class="ui:mt-2 ui:flex ui:items-center ui:justify-between ui:gap-2 ui:md:items-start">
          <h1
            id={titleId}
            class="ui:min-w-0 ui:flex-1 ui:scroll-mt-24 ui:text-2xl ui:tracking-tight ui:text-foreground ui:sm:text-3xl"
          >
            {lesson.title}
          </h1>
          {@render titleActions?.()}
        </div>

        {#if content}
          <div class="ui:mt-6">
            {@render content()}
          </div>
        {:else if lesson.video}
          <div class="ui:mt-6 ui:w-full ui:overflow-hidden ui:rounded-lg">
            <MediaPlayer
              source={{
                type: lesson.video.type,
                url: playbackUrl,
                hls: isHls,
                metadata: {
                  ...(lesson.video.metadata ?? {}),
                  title: lesson.video.metadata?.title ?? lesson.title
                },
                tracks: captionTracks
              }}
              options={{
                maxHeight: '569px',
                width: '100%',
                controls: true,
                playsinline: true,
                onBeforeHlsLoad: isHls ? onBeforeHlsLoad : undefined,
                playbackErrorLabel,
                playbackReloadLabel,
                onPlaybackReload: isHls ? async () => true : undefined
              }}
            />
          </div>
        {/if}

        {#if !content}
          <div class="prose lesson-body ui:sm:prose-sm ui:mt-8 ui:max-w-none ui:dark:text-white">
            {#if injectedBody.html}
              <SafeHtmlContent content={injectedBody.html} />
            {:else}
              <p class="ui:text-muted-foreground">No content yet.</p>
            {/if}
          </div>
        {/if}

        <Callout variant="inline" {callout} animation={resolvedCalloutAnimation} />
      {/if}
    </div>

    <ContentFooterNav />
  </div>

  {#if lesson.isUnlocked && (outlineItems.length > 0 || outlineActions)}
    <aside class="ui:hidden ui:w-60 ui:shrink-0 ui:lg:block">
      <div class="ui:sticky ui:top-12 ui:z-10 ui:max-h-[calc(100dvh-3rem)] ui:overflow-y-auto">
        <div class="ui:px-4 ui:py-8">
          {#if outlineItems.length > 0}
            <PageOutline items={outlineItems} label={outlineLabel} hideBelow="never" />
          {/if}
          {#if outlineActions}
            <div class={outlineItems.length > 0 ? 'ui:mt-6 ui:border-t ui:border-border ui:pt-4' : ''}>
              {@render outlineActions()}
            </div>
          {/if}
        </div>
      </div>
    </aside>
  {/if}
</div>

<style>
  :global(.lesson-body h1),
  :global(.lesson-body h2),
  :global(.lesson-body h3) {
    scroll-margin-top: 6rem;
  }
</style>

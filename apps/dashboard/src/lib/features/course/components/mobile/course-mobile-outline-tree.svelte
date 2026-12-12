<script lang="ts">
  import { getCourseOutline } from '@cio/utils/functions/course-content';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import LockIcon from '@lucide/svelte/icons/lock';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import * as Collapsible from '@cio/ui/base/collapsible';
  import { ContentType } from '@cio/utils/constants/content';
  import { courseApi } from '$features/course/api';
  import { getContentItemsProgress, getContentRoute, getCourseContent } from '$features/course/utils/content';
  import {
    formatSectionCompletionLabel,
    getActiveSectionId,
    getSectionIdForContentItem,
    isContentItemInPath
  } from '$features/course/utils/content-navigation';
  import { CircleCheckIcon } from '$features/ui/icons';
  import { t } from '$lib/utils/functions/translations';
  import { getContentLockIndicatorLabelKey } from '$features/course/utils/content-lock-utils';
  import CourseContentIcon from '$features/course/components/course-content-icon.svelte';
  import { isCourseLearnerView } from '$lib/utils/store/app';
  import { SvelteSet } from 'svelte/reactivity';
  import { getSessionIndicatorPhase, liveSessionClock } from '$features/course/utils/live-session-phase';
  import LiveSessionIndicator from '$features/course/components/lesson/live-session-indicator.svelte';

  interface Props {
    path: string;
    courseId: string;
    class?: string;
  }

  let { path, courseId, class: className = '' }: Props = $props();

  const contentData = $derived(getCourseContent(courseApi.course));
  const currentPath = $derived(path || page.url.pathname);
  const activeSectionId = $derived(getActiveSectionId(courseApi.course, currentPath));
  const activeItemId = $derived.by(() => {
    const items = contentData.grouped ? contentData.sections.flatMap((section) => section.items) : contentData.items;

    return items.find((item) => isContentItemInPath(item.id, currentPath))?.id ?? null;
  });

  let expandedSectionIds = new SvelteSet<string>();
  let trackedActiveSectionId = $state<string | null>(null);

  $effect(() => {
    if (!contentData.grouped || !activeSectionId) {
      return;
    }

    if (activeSectionId === trackedActiveSectionId) {
      return;
    }

    trackedActiveSectionId = activeSectionId;
    expandedSectionIds.clear();
    expandedSectionIds.add(activeSectionId);
  });

  function isSectionOpen(sectionId: string): boolean {
    return expandedSectionIds.has(sectionId);
  }

  function handleSectionOpenChange(sectionId: string, open: boolean) {
    if (open) {
      expandedSectionIds.add(sectionId);
      return;
    }

    expandedSectionIds.delete(sectionId);
  }

  export function collapseToActiveSection() {
    if (!activeSectionId) {
      return;
    }

    expandedSectionIds.clear();
    expandedSectionIds.add(activeSectionId);
    trackedActiveSectionId = activeSectionId;
  }

  export function getActiveItemId() {
    return activeItemId;
  }
</script>

{#snippet contentItemIndicators(
  contentItem: (typeof contentData.items)[number],
  isContentLocked: boolean,
  isLockedForStudent: boolean
)}
  {@const sessionPhase =
    contentItem.type === ContentType.Lesson ? getSessionIndicatorPhase(contentItem, $liveSessionClock) : null}
  {#if contentItem.isComplete}
    <span class="shrink-0">
      <CircleCheckIcon size={16} filled />
    </span>
  {/if}
  {#if sessionPhase === 'live'}
    <LiveSessionIndicator phase={sessionPhase} />
  {:else if isContentLocked || isLockedForStudent}
    <span
      class="shrink-0"
      title={$t(getContentLockIndicatorLabelKey(isContentLocked, contentItem.lockReason))}
      aria-label={$t(getContentLockIndicatorLabelKey(isContentLocked, contentItem.lockReason))}
    >
      <LockIcon size={12} />
    </span>
  {:else if sessionPhase}
    <LiveSessionIndicator phase={sessionPhase} />
  {/if}
{/snippet}

{#snippet contentItemRow(contentItem: (typeof contentData.items)[number])}
  {@const isContentLocked = (contentItem.isUnlocked ?? true) === false}
  {@const isLockedForStudent = $isCourseLearnerView && (isContentLocked || contentItem.accessible === false)}
  {@const isActive = isContentItemInPath(contentItem.id, currentPath)}
  {@const rowClass =
    'flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors ' +
    (isActive ? 'ui:text-primary font-medium' : 'ui:text-foreground hover:ui:bg-muted') +
    (isLockedForStudent ? ' cursor-not-allowed opacity-50' : '')}

  {#if isLockedForStudent}
    <span
      title={contentItem.title}
      data-sidebar-content-id={contentItem.id}
      class={rowClass}
      aria-disabled="true"
      aria-current={isActive ? 'page' : undefined}
    >
      <CourseContentIcon type={contentItem.type} size={14} />
      <span class="min-w-0 flex-1 truncate">{contentItem.title}</span>
      <div class="ml-auto flex items-center gap-1">
        {@render contentItemIndicators(contentItem, isContentLocked, isLockedForStudent)}
      </div>
    </span>
  {:else}
    <a
      href={resolve(getContentRoute(courseId, contentItem), {})}
      title={contentItem.title}
      data-sidebar-content-id={contentItem.id}
      class={rowClass}
      aria-current={isActive ? 'page' : undefined}
      onclick={() => {
        if (contentData.grouped) {
          const sectionId = getSectionIdForContentItem(courseApi.course, contentItem.id);
          if (sectionId) {
            expandedSectionIds.clear();
            expandedSectionIds.add(sectionId);
          }
        }
      }}
    >
      <CourseContentIcon type={contentItem.type} size={14} />
      <span class="min-w-0 flex-1 truncate">{contentItem.title}</span>
      <div class="ml-auto flex items-center gap-1">
        {@render contentItemIndicators(contentItem, isContentLocked, isLockedForStudent)}
      </div>
    </a>
  {/if}
{/snippet}

<nav class="flex flex-col gap-1 {className}" aria-label={$t('course.navItems.nav_content')}>
  {#if contentData.grouped}
    {#each getCourseOutline(contentData) as entry (entry.id)}
      {#if entry.kind === 'item'}
        {@render contentItemRow(entry.item)}
      {:else}
        {@const section = entry.section}
        {@const sectionProgress = getContentItemsProgress(section.items)}
        {@const sectionOpen = isSectionOpen(section.id)}
        <Collapsible.Root
          open={sectionOpen}
          onOpenChange={(open) => handleSectionOpenChange(section.id, open)}
          class="group/section"
        >
          <Collapsible.Trigger
            class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium"
          >
            <CourseContentIcon type={ContentType.Section} size={12} />
            <span class="min-w-0 flex-1 truncate">{section.title}</span>
            <div class="ml-auto flex items-center gap-1">
              {#if sectionProgress.total > 0}
                <span
                  class="shrink-0 text-[11px] font-medium tabular-nums {sectionProgress.completed ===
                  sectionProgress.total
                    ? 'ui:text-green-600'
                    : 'ui:text-muted-foreground'}"
                >
                  {formatSectionCompletionLabel(sectionProgress.completed, sectionProgress.total)}
                </span>
              {/if}
              <ChevronRightIcon
                class="text-muted-foreground size-3.5 shrink-0 transition-transform duration-200 group-data-[state=open]/section:rotate-90"
              />
            </div>
          </Collapsible.Trigger>
          <Collapsible.Content class="ml-2 flex flex-col gap-0.5 border-l pl-2">
            {#each section.items as contentItem (contentItem.id)}
              {@render contentItemRow(contentItem)}
            {/each}
          </Collapsible.Content>
        </Collapsible.Root>
      {/if}
    {/each}
  {:else}
    {#each contentData.items as contentItem (contentItem.id)}
      {@render contentItemRow(contentItem)}
    {/each}
  {/if}
</nav>

<style>
  a {
    text-decoration: none;
  }
</style>

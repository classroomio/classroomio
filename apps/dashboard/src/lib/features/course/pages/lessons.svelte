<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { Empty } from '@cio/ui/custom/empty';
  import { Spinner } from '@cio/ui/base/spinner';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { Button } from '@cio/ui/base/button';
  import { MachineCabinet } from '@cio/ui/custom/animation';
  import { RoleBasedSecurity } from '$features/ui';
  import { openAddContentModal } from '$features/course/components/content/open-content-create';
  import TemplateUpdateAlert from '$features/course/components/template-update-alert.svelte';
  import ContentList from '$features/course/components/lesson/content-list.svelte';
  import ContentSectionList from '$features/course/components/lesson/content-section-list.svelte';
  import RequirementSummary from '$features/course/components/lesson/requirement-summary.svelte';
  import PastSessionsSection from '$features/course/components/lesson/past-sessions-section.svelte';
  import CourseContentIcon from '$features/course/components/course-content-icon.svelte';
  import { contentApi, courseApi } from '$features/course/api';
  import { t } from '$lib/utils/functions/translations';
  import { isOrgStudent } from '$lib/utils/store/app';
  import { profile } from '$lib/utils/store/user';
  import { getPastLiveSessions, liveSessionClock } from '$features/course/utils/live-session-phase';
  import { getCourseContent, getContentRoute } from '$features/course/utils/content';
  import { getCourseRouteBase } from '$features/course/utils/functions';
  import { getFirstIncompleteNavigableContent } from '$features/course/utils/content-navigation';
  import { isSingleActivityCourse } from '$features/course/utils/course-format';
  import { ContentType } from '@cio/utils/constants/content';
  import PackageIcon from '@lucide/svelte/icons/package';
  import { flip } from 'svelte/animate';
  import { tick } from 'svelte';
  import { dndzone, TRIGGERS, type DndEvent, type DndEventInfo } from 'svelte-dnd-action';
  import {
    buildSidebarOutline,
    outlineReorderPayload,
    outlineToCourseContent,
    toOutlineEntry,
    updateSidebarOutlineZone
  } from '$features/course/utils/sidebar-outline';
  import type { ContentDndItem, SidebarOutlineEntry } from '$features/course/utils/types';

  interface Props {
    courseId: string;
    reorder?: boolean;
  }

  let { courseId, reorder = $bindable(false) }: Props = $props();

  const contentData = $derived(getCourseContent(courseApi.course));
  const contentLength = $derived(contentData.grouped ? contentData.sections.length : contentData.items.length);
  const contentItems = $derived(
    contentData.grouped ? contentData.sections.flatMap((section) => section.items) : contentData.items
  );
  const navigableContentItems = $derived(
    contentItems.filter(
      (item) =>
        item.type === ContentType.Lesson || item.type === ContentType.Exercise || item.type === ContentType.Activity
    )
  );

  const sectionsTotal = $derived(
    contentData.grouped ? contentData.sections.filter((section) => section.id !== 'ungrouped').length : 0
  );
  const isLiveCourse = $derived(courseApi.course?.type === 'LIVE_CLASS');
  const lessonsTotal = $derived(contentItems.filter((item) => item.type === ContentType.Lesson).length);
  const exercisesTotal = $derived(contentItems.filter((item) => item.type === ContentType.Exercise).length);
  const activitiesTotal = $derived(contentItems.filter((item) => item.type === ContentType.Activity).length);

  const ROOT_FLIP_MS = 200;
  const OUTLINE_DND_TYPE = 'lessons-page-outline';
  let draggedOutline = $state<SidebarOutlineEntry[] | null>(null);
  let isDraggingSection = $state(false);
  let isSavingOutline = $state(false);
  let finalizeVersion = 0;
  const outline = $derived(draggedOutline ?? buildSidebarOutline(contentData));

  function handleZoneConsider(sectionId: string | null, entries: SidebarOutlineEntry[], info: DndEventInfo) {
    if (info.trigger === TRIGGERS.DRAG_STARTED) {
      isDraggingSection = outline.some((entry) => entry.id === info.id && entry.kind === 'section');
    }
    draggedOutline = updateSidebarOutlineZone(outline, sectionId, entries);
  }

  async function handleZoneFinalize(sectionId: string | null, entries: SidebarOutlineEntry[], info: DndEventInfo) {
    draggedOutline = updateSidebarOutlineZone(outline, sectionId, entries);
    if (info.trigger === TRIGGERS.DROPPED_INTO_ANOTHER) return;

    const version = ++finalizeVersion;
    await tick();
    if (version !== finalizeVersion) return;

    const course = courseApi.course;
    const finalOutline = draggedOutline ?? outline;
    isDraggingSection = false;
    if (!course?.content) {
      draggedOutline = null;
      return;
    }

    const previousContent = course.content;
    const payload = outlineReorderPayload(finalOutline);
    course.content = outlineToCourseContent(finalOutline, true);
    draggedOutline = null;
    isSavingOutline = true;
    const isSaved = await contentApi.reorder(course.id, payload);
    isSavingOutline = false;
    if (isSaved || courseApi.course?.id !== course.id) return;

    courseApi.course.content = previousContent;
  }

  function handleRootConsider(event: CustomEvent<DndEvent<SidebarOutlineEntry | ContentDndItem>>) {
    handleZoneConsider(null, event.detail.items.map(toOutlineEntry), event.detail.info);
  }

  function handleRootFinalize(event: CustomEvent<DndEvent<SidebarOutlineEntry | ContentDndItem>>) {
    void handleZoneFinalize(null, event.detail.items.map(toOutlineEntry), event.detail.info);
  }

  let isFetching: boolean = $state(false);
  let hasHandledNext = $state(false);

  const isCourseLoadedForThisPage = $derived(courseApi.course?.id === courseId);
  const canResolveNext = $derived(isCourseLoadedForThisPage && navigableContentItems.length > 0 && !hasHandledNext);
  const isNextRequested = $derived(page.url.searchParams.get('next') === 'true');
  const hasNoNavigableContent = $derived(isCourseLoadedForThisPage && navigableContentItems.length === 0);
  const isResolvingNext = $derived(isNextRequested && !hasNoNavigableContent);

  let observedEndedSessions: { courseId: string; count: number } | null = null;

  $effect(() => {
    if (!isCourseLoadedForThisPage || !isLiveCourse) return;

    const count = getPastLiveSessions(contentItems, $liveSessionClock).length;
    const previous = observedEndedSessions;
    observedEndedSessions = { courseId, count };
    const sessionJustEnded = previous?.courseId === courseId && count > previous.count;
    if (!sessionJustEnded || !$profile.id) return;

    void courseApi.refreshCourse(courseId, $profile.id);
  });

  const scormPackageItem = $derived(
    isSingleActivityCourse(courseApi.course)
      ? (navigableContentItems.find((item) => item.type === ContentType.Activity) ?? null)
      : null
  );

  $effect(() => {
    if (!isCourseLoadedForThisPage || !scormPackageItem || isFetching) return;

    goto(getContentRoute(courseId, scormPackageItem), { replaceState: true });
  });

  $effect(() => {
    if (!canResolveNext || isFetching || !isNextRequested) return;

    hasHandledNext = true;
    const base = getCourseRouteBase();
    const incompleteContent = getFirstIncompleteNavigableContent(courseApi.course);
    if (incompleteContent) {
      goto(getContentRoute(courseId, incompleteContent, base));
    } else {
      goto(`${base}/${courseId}/lessons`, { replaceState: true });
    }
  });
</script>

<TemplateUpdateAlert />

{#if isResolvingNext}
  <div class="flex justify-center py-16">
    <Spinner />
  </div>
{:else if contentLength > 0}
  <div
    class="mb-5 grid grid-cols-1 gap-3 {activitiesTotal > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}"
    role="region"
    aria-label={t.get('course.navItem.lessons.heading_v2')}
  >
    <div class="ui:border-border flex flex-col gap-1 rounded-lg border px-4 py-3">
      <div class="ui:text-muted-foreground flex items-center gap-2 text-xs font-medium">
        <CourseContentIcon type={ContentType.Section} size={14} />
        <span>{$t('course.navItem.lessons.stats.sections')}</span>
      </div>
      <p class="text-2xl font-semibold tabular-nums">{sectionsTotal}</p>
    </div>
    <div class="ui:border-border flex flex-col gap-1 rounded-lg border px-4 py-3">
      <div class="ui:text-muted-foreground flex items-center gap-2 text-xs font-medium">
        <CourseContentIcon type={ContentType.Lesson} size={14} />
        <span>{$t('course.navItem.lessons.stats.lessons')}</span>
      </div>
      <p class="text-2xl font-semibold tabular-nums">{lessonsTotal}</p>
    </div>
    <div class="ui:border-border flex flex-col gap-1 rounded-lg border px-4 py-3">
      <div class="ui:text-muted-foreground flex items-center gap-2 text-xs font-medium">
        <CourseContentIcon type={ContentType.Exercise} size={14} />
        <span>{$t('course.navItem.lessons.stats.exercises')}</span>
      </div>
      <p class="text-2xl font-semibold tabular-nums">{exercisesTotal}</p>
    </div>
    {#if activitiesTotal > 0}
      <div class="ui:border-border flex flex-col gap-1 rounded-lg border px-4 py-3">
        <div class="ui:text-muted-foreground flex items-center gap-2 text-xs font-medium">
          <CourseContentIcon type={ContentType.Activity} size={14} />
          <span>{$t('course.navItem.lessons.stats.activities')}</span>
        </div>
        <p class="text-2xl font-semibold tabular-nums">{activitiesTotal}</p>
      </div>
    {/if}
  </div>

  {#if isLiveCourse && !reorder}
    <PastSessionsSection {courseId} items={contentItems} />
  {/if}

  {#if reorder}
    <p class="text-center text-xs text-gray-400 italic dark:text-white">
      {$t('course.navItem.lessons.drag')}
    </p>
  {/if}

  <RequirementSummary />

  {#if contentData.grouped}
    <div
      class="py-3"
      use:dndzone={{
        items: outline,
        type: OUTLINE_DND_TYPE,
        flipDurationMs: ROOT_FLIP_MS,
        dragDisabled: !reorder || isSavingOutline,
        dropTargetStyle: { border: '2px #1d4ed8 solid', 'border-style': 'dashed' }
      }}
      onconsider={handleRootConsider}
      onfinalize={handleRootFinalize}
    >
      {#each outline as entry (entry.id)}
        <div class={reorder ? 'cursor-grab active:cursor-grabbing' : ''} animate:flip={{ duration: ROOT_FLIP_MS }}>
          {#if entry.kind === 'section'}
            <ContentSectionList
              {reorder}
              sectionId={entry.section.id}
              dndType={OUTLINE_DND_TYPE}
              dropFromOthersDisabled={isDraggingSection || isSavingOutline}
              onZoneConsider={handleZoneConsider}
              onZoneFinalize={handleZoneFinalize}
            />
          {:else}
            <ContentList {reorder} standaloneItem={entry.item} />
          {/if}
        </div>
      {/each}
    </div>
  {:else}
    <ContentList {reorder} />
  {/if}
{:else if isSingleActivityCourse(courseApi.course)}
  <Empty
    title={$t('course.navItem.lessons.activities.single_activity_empty_title')}
    description={$isOrgStudent
      ? $t('course.navItem.lessons.activities.single_activity_empty_student_desc')
      : $t('course.navItem.lessons.activities.single_activity_empty_description')}
    icon={PackageIcon}
    variant="page"
    class="text-center"
  >
    {#if !$isOrgStudent}
      <RoleBasedSecurity allowedRoles={[1, 2]}>
        <Button variant="secondary" onclick={() => openAddContentModal(courseId)}>
          <PlusIcon size={16} />
          {$t('course.navItem.lessons.activities.add_package_button')}
        </Button>
      </RoleBasedSecurity>
    {/if}
  </Empty>
{:else}
  <Empty
    title={$t('course.navItem.lessons.empty_title')}
    description={$isOrgStudent
      ? $t('course.navItem.lessons.student_body_content')
      : $t('course.navItem.lessons.empty_description')}
    variant="page"
    class="ui:text-center"
  >
    {#snippet media()}
      <div class="mx-auto h-52 w-full max-w-[340px]">
        <MachineCabinet
          lessons={$t('course.navItem.lessons.heading').toLocaleUpperCase()}
          exercises={$t('course.navItem.lessons.stats.exercises').toLocaleUpperCase()}
          certificates={$t('course.navItem.lessons.empty_drawer_certificates').toLocaleUpperCase()}
        />
      </div>
    {/snippet}
    <RoleBasedSecurity allowedRoles={[1, 2]}>
      <Button onclick={() => openAddContentModal(courseId)}>
        <PlusIcon size={16} />
        {$t('course.navItem.lessons.add_content')}
      </Button>
    </RoleBasedSecurity>
  </Empty>
{/if}

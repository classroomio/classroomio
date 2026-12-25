<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { browser } from '$app/environment';
  import { afterNavigate, goto } from '$app/navigation';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import * as Block from '@cio/ui/custom/block';
  import { Empty } from '@cio/ui/custom/empty';
  import { CourseSidebar } from '$features/course/components/sidebar';
  import { CourseHeader } from '$features/course/components';
  import type { Course } from '$features/course/types';
  import { Button } from '@cio/ui/base/button';
  import { Confetti, NotPermittedModal } from '$features/ui';
  import { courseApi } from '$features/course/api';
  import { rateLimitedUntil } from '$lib/utils/services/api/rate-limit';
  import { courseOriginStore } from '$features/course/store/course-origin.svelte';
  import { switchToOwnerOrg } from '$features/org/utils/owner-org';
  import ContentCreateModal from '$features/course/components/content/content-create-modal.svelte';
  import CourseCompletionModal from '$features/course/components/ceritficate/course-completion-modal.svelte';
  import CopyCourseModal from '$features/course/components/copy-course-modal.svelte';
  import StudentContentLockedNotice from '$features/course/components/student-content-locked-notice.svelte';
  import { aiAssistantPanelDefinition, ContentAskAiBar, AI_ASSISTANT_PANEL_ID } from '$features/ai-assistant';
  import {
    getContentAskAiBarWidthClass,
    isCourseContentLockedForStudent
  } from '$features/ai-assistant/utils/content-ask-ai-bar';
  import { initialChatPrompt, openAiAssistant } from '$features/ai-assistant/utils/store';
  import { sidePanel, SidePanelRail } from '$features/side-panel';
  import { IS_AI_ENABLED } from '$lib/utils/constants/ai';
  import { transcriptPanelDefinition } from '$features/course/components/lesson/video/transcript-panel-definition';
  import { get } from 'svelte/store';
  import { page } from '$app/state';
  import { profile } from '$lib/utils/store/user';
  import { currentOrg, isOrgAdmin, orgs } from '$lib/utils/store/org';
  import { isCourseLearnerView } from '$lib/utils/store/app';
  import { isMobileStore } from '@cio/ui/hooks/is-mobile.svelte';
  import { CourseMobileBottomNav } from '$features/course/components/mobile';
  import { getCourseProgress } from '$features/course/utils/content';
  import { isCourseMobileBottomNavVisible } from '$features/course/utils/mobile-bottom-nav';
  import { t } from '$lib/utils/functions/translations';
  import { ContentType } from '@cio/utils/constants/content';
  import type { CourseMember } from '$features/course/utils/types';
  import {
    COURSE_SIDEBAR_DEFAULT_WIDTH,
    COURSE_SIDEBAR_MAX_WIDTH,
    COURSE_SIDEBAR_MIN_WIDTH,
    COURSE_SIDEBAR_OPEN_STORAGE_KEY,
    COURSE_SIDEBAR_STORAGE_KEY
  } from '$features/course/components/sidebar/constants';

  if (IS_AI_ENABLED) {
    sidePanel.register(aiAssistantPanelDefinition);
  }

  sidePanel.register(transcriptPanelDefinition);

  interface Props {
    children?: import('svelte').Snippet;
    data: {
      course?: Course;
      courseId: string;
      exerciseId?: string;
    };
  }

  let { children, data }: Props = $props();
  const courseId = $derived(data.courseId);
  const loadedCourseId = $derived(courseApi.course?.id);
  const serverCourseState = $derived(
    data.course
      ? `${data.course.id}:${data.course.updatedAt ?? ''}:${JSON.stringify(data.course.certificate ?? null)}`
      : ''
  );
  const currentPath = $derived(page.url.pathname);
  let sidebarWidth = $state(COURSE_SIDEBAR_DEFAULT_WIDTH);
  let hasLoadedSidebarWidth = $state(false);
  let sidebarOpen = $state(true);
  let hasLoadedSidebarOpen = $state(false);
  let sidebarProviderElement = $state<HTMLDivElement | null>(null);
  let appliedServerCourseState = $state('');

  let appliedServerCourse: Course | undefined;

  $effect(() => {
    const profileId = $profile.id;
    const serverCourse = data.course;
    if (!courseId || !profileId) return;

    if (serverCourse?.id === courseId && serverCourse !== appliedServerCourse) {
      appliedServerCourse = serverCourse;
      untrack(() => courseApi.setCourse(serverCourse, profileId));
      return;
    }

    if (loadedCourseId === courseId) return;

    untrack(() => {
      void courseApi.ensureCourse(courseId, profileId);
    });
  });

  $effect(() => {
    if (!courseId || loadedCourseId !== courseId) return;

    switchToOwnerOrg(courseApi.course?.group?.organizationId, $currentOrg.id, $orgs);
  });

  const isCourseReady = $derived(loadedCourseId === courseId && !!courseApi.group.id);

  afterNavigate(({ from }) => {
    courseOriginStore.record(courseId, from?.url ?? null);
  });

  onDestroy(() => {
    if (browser) courseOriginStore.clear();
  });

  const user: CourseMember | undefined = $derived(
    courseApi.group.people.find((person) => person.profileId === $profile.id)
  );
  const canCheck = $derived(!!$profile.id && isCourseReady);

  const serverAuthorizedCourse = $derived(data.course?.id === courseId);

  const isForbidden = $derived.by(() => {
    if (courseApi.isForbidden) return true;
    if (!isCourseReady || !canCheck) return false;

    if ($isOrgAdmin === null) return false;

    if ($isOrgAdmin || user) return false;

    return !serverAuthorizedCourse;
  });

  // Fall back to the `/org/*` placeholder only while the org is still loading; the org layout
  // swaps `*` for the current siteName once it resolves.
  const forbiddenHref = $derived.by(() => {
    if ($isCourseLearnerView) return '/lms/mylearning';

    const siteName = $currentOrg.siteName;

    return siteName ? `/org/${siteName}` : '/org/*';
  });

  function handleRetryCourse() {
    void courseApi.refreshCourse(courseId, $profile.id);
  }

  function handleForbiddenGo() {
    goto(forbiddenHref);
  }

  const isExercisePage = $derived(!!data.exerciseId);

  const lessonId = $derived(page.params.lessonId as string | undefined);
  const exerciseId = $derived((page.params.exerciseId as string | undefined) ?? data.exerciseId);
  const activityId = $derived(page.params.activityId as string | undefined);
  const isContentPage = $derived(Boolean(lessonId || exerciseId || activityId));
  const isEditMode = $derived(page.url.searchParams.get('mode') === 'edit');

  const contentAskAiWidthClass = $derived(getContentAskAiBarWidthClass({ lessonId, activityId, isEditMode }));

  const isContentLockedForStudent = $derived(
    isCourseContentLockedForStudent(
      courseApi.course,
      lessonId ?? exerciseId ?? activityId,
      lessonId ? ContentType.Lesson : exerciseId ? ContentType.Exercise : activityId ? ContentType.Activity : null
    )
  );

  const isEditingLesson = $derived(currentPath.includes('/lessons/') && isEditMode);
  const isCoursePagePathLocked = $derived(
    $isCourseLearnerView && !isContentPage && Boolean(courseApi.course?.pathLock)
  );

  const showContentAskAiBar = $derived(
    isCourseReady &&
      isContentPage &&
      IS_AI_ENABLED &&
      !($isCourseLearnerView && isContentLockedForStudent) &&
      sidePanel.activePanelId !== AI_ASSISTANT_PANEL_ID &&
      !isEditingLesson
  );

  const courseProgress = $derived(getCourseProgress(courseApi.course));
  const showMobileBottomNav = $derived(
    isCourseMobileBottomNavVisible({
      isCourseLearnerView: $isCourseLearnerView,
      isMobile: isMobileStore.current,
      isContentPage,
      courseProgress
    })
  );

  const contentAskAiBarBottomClass = $derived(showMobileBottomNav ? 'bottom-24' : 'bottom-4');
  const contentAskAiBarExpandedBottomClass = $derived(showMobileBottomNav ? 'bottom-24' : 'bottom-0');

  function clampSidebarWidth(width: number) {
    return Math.min(COURSE_SIDEBAR_MAX_WIDTH, Math.max(COURSE_SIDEBAR_MIN_WIDTH, width));
  }

  function handleSidebarWidthChange(width: number) {
    sidebarWidth = clampSidebarWidth(width);
  }

  function handleSidebarWidthPreview(width: number) {
    const nextWidth = clampSidebarWidth(width);

    sidebarProviderElement?.style.setProperty('--sidebar-width', `${nextWidth}px`);
  }

  function handleSidePanelWidthPreview(width: number) {
    sidebarProviderElement?.style.setProperty('--side-panel-width', `${width}px`);
  }

  onMount(() => {
    try {
      const storedWidth = Number(localStorage.getItem(COURSE_SIDEBAR_STORAGE_KEY));

      if (Number.isFinite(storedWidth)) {
        sidebarWidth = clampSidebarWidth(storedWidth);
      }

      const storedOpen = localStorage.getItem(COURSE_SIDEBAR_OPEN_STORAGE_KEY);

      if (storedOpen !== null) {
        sidebarOpen = storedOpen !== 'false';
      }
    } catch {
      // localStorage unavailable
    }

    hasLoadedSidebarWidth = true;
    hasLoadedSidebarOpen = true;

    if (IS_AI_ENABLED && get(initialChatPrompt)) {
      openAiAssistant();
    }
  });

  $effect(() => {
    if (!hasLoadedSidebarWidth) {
      return;
    }

    try {
      localStorage.setItem(COURSE_SIDEBAR_STORAGE_KEY, String(Math.round(sidebarWidth)));
    } catch {
      // localStorage unavailable
    }
  });

  $effect(() => {
    if (!hasLoadedSidebarOpen) {
      return;
    }

    try {
      localStorage.setItem(COURSE_SIDEBAR_OPEN_STORAGE_KEY, String(sidebarOpen));
    } catch {
      // localStorage unavailable
    }
  });
</script>

<svelte:head>
  <title>{courseApi.course?.title || 'ClassroomIO Course'}</title>
</svelte:head>

<NotPermittedModal
  open={isForbidden}
  entityType="course"
  buttonText={$isCourseLearnerView ? $t('common.back_to_my_learning') : $t('course.not_permitted.button')}
  onAction={handleForbiddenGo}
/>

<Sidebar.Provider
  bind:open={sidebarOpen}
  bind:ref={sidebarProviderElement}
  data-sveltekit-preload-data="off"
  style={`--sidebar-width: ${sidebarWidth}px; --side-panel-width: ${sidePanel.width}px;`}
>
  <CourseSidebar
    path={currentPath}
    id={courseId}
    {isCourseReady}
    {sidebarWidth}
    onSidebarWidthPreview={handleSidebarWidthPreview}
    onSidebarWidthChange={handleSidebarWidthChange}
  />

  <Sidebar.Inset class="min-w-0 flex-1 {showMobileBottomNav ? 'pb-24' : ''}">
    <CourseHeader />
    <ContentCreateModal />
    <CourseCompletionModal />
    <CopyCourseModal />

    {#if isForbidden}
      <div class="mx-auto flex h-[calc(100vh-56px)] w-full items-center justify-center p-6">
        <Empty title={$t('course.not_permitted.header')} description={$t('course.not_permitted.body')} variant="page">
          <div class="mt-4 flex justify-center">
            <Button onclick={handleForbiddenGo} variant="outline">
              {$isCourseLearnerView ? $t('common.back_to_my_learning') : $t('course.not_permitted.button')}
            </Button>
          </div>
        </Empty>
      </div>
    {:else if courseApi.isNotFound}
      <div class="mx-auto flex h-[calc(100vh-56px)] w-full items-center justify-center p-6">
        <Empty title={$t('course.not_found.header')} description={$t('course.not_found.body')} variant="page">
          <div class="mt-4 flex justify-center">
            <Button onclick={handleForbiddenGo} variant="outline">
              {$isCourseLearnerView ? $t('common.back_to_my_learning') : $t('course.not_permitted.button')}
            </Button>
          </div>
        </Empty>
      </div>
    {:else if courseApi.loadError && !isCourseReady}
      <div class="mx-auto flex h-[calc(100vh-56px)] w-full items-center justify-center p-6">
        <Empty
          title={$t('course.load_failed.header')}
          description={$rateLimitedUntil ? $t('course.load_failed.rate_limited_body') : $t('course.load_failed.body')}
          variant="page"
        >
          <div class="mt-4 flex justify-center">
            <Button onclick={handleRetryCourse} variant="outline" disabled={!!$rateLimitedUntil}>
              {$t('course.load_failed.retry')}
            </Button>
          </div>
        </Empty>
      </div>
    {:else if !isCourseReady}
      <div class="mx-auto flex h-[calc(100vh-56px)] w-full items-center justify-center">
        <Block.Loader
          blockText={false}
          title={$t('common.loading_states.opening_course.title')}
          caption={$t('common.loading_states.opening_course.caption')}
        />
      </div>
    {:else if isCoursePagePathLocked}
      <div class="mx-auto w-full max-w-3xl px-4 py-10">
        <StudentContentLockedNotice reason="path_locked" />
      </div>
    {:else}
      {#if isExercisePage}
        <Confetti />
      {/if}

      {@render children?.()}

      {#if showContentAskAiBar}
        <ContentAskAiBar
          class={contentAskAiWidthClass}
          bottomClass={contentAskAiBarBottomClass}
          expandedBottomClass={contentAskAiBarExpandedBottomClass}
        />
      {/if}

      {#if showMobileBottomNav}
        <CourseMobileBottomNav {courseId} path={currentPath} />
      {/if}
    {/if}
  </Sidebar.Inset>

  <SidePanelRail onWidthPreview={handleSidePanelWidthPreview} />
</Sidebar.Provider>

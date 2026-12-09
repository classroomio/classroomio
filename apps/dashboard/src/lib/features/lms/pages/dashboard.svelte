<script lang="ts">
  import { goto } from '$app/navigation';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { Empty } from '@cio/ui/custom/empty';
  import { BlurFade } from '@cio/ui/custom/animation/blurfade';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { CourseCard, LearningPathCard, type CourseCardLabels, type LearningPathCardLabels } from '@cio/ui';
  import { learnerPathStore } from '$features/learning-path/api/learning-path.svelte';
  import PathStatusLine from '$features/learning-path/components/path-status-line.svelte';
  import { enrolledApi } from '$features/lms/api/enrolled.svelte';
  import { lmsExercisesApi } from '$features/lms/api/exercises.svelte';
  import { locale, t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgDomain } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { coursesApi } from '$features/course/api';
  import CoursePreviewModal from '$features/lms/components/course-preview-modal.svelte';
  import type { RecommendedCourses } from '$features/course/types';
  import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
  import AlertCircleIcon from '@lucide/svelte/icons/alert-circle';
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import CheckCircle2Icon from '@lucide/svelte/icons/circle-check-big';
  import ClipboardListIcon from '@lucide/svelte/icons/clipboard-list';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import TargetIcon from '@lucide/svelte/icons/target';
  import { copyPublicCoursePageUrl, openCoursePreview } from '$features/course/utils/course-preview';
  import { getStudentCourseProgressPercent, isStudentCourseComplete } from '$features/course/utils/compliance-utils';
  import { getStudentCourseContinuePath } from '$features/course/utils/student-course-navigation';
  import { SquareCheckBig } from '@lucide/svelte';
  import { PathIcon } from '@cio/ui/custom/moving-icons';
  import { getCourseProgressCounts } from '$features/course/utils/functions';
  import { getCourseContentSummaryLabels } from '$features/course/utils/course-format';

  type EnrolledCourse = (typeof coursesApi.enrolledCourses)[number];

  let selectedCourse = $state<RecommendedCourses[number] | null>(null);
  let previewOpen = $state(false);

  let totalCompleted = $derived(
    coursesApi.enrolledCourses.reduce((acc, course) => acc + getCourseCompletedItems(course), 0)
  );

  let totalLessons = $derived(coursesApi.enrolledCourses.reduce((acc, course) => acc + getCourseTotalItems(course), 0));

  let progressPercentage = $derived(totalLessons > 0 ? Math.round((totalCompleted / totalLessons) * 100) : 0);

  let inProgressCourses = $derived(coursesApi.enrolledCourses.filter((course) => !isStudentCourseComplete(course)));
  let completedCourses = $derived(coursesApi.enrolledCourses.filter((course) => isStudentCourseComplete(course)));
  let currentCourse = $derived.by(
    () => getHighlightedCourses(inProgressCourses)[0] ?? coursesApi.enrolledCourses[0] ?? null
  );
  let shouldShowCertificateHero = $derived.by(() => {
    if (!currentCourse || coursesApi.enrolledCourses.length !== 1) {
      return false;
    }

    return isStudentCourseComplete(currentCourse) && currentCourse.certificateEarnedAt != null;
  });

  const gridPaths = $derived.by(() => [
    ...[...learnerPathStore.inProgressPaths].sort((a, b) => b.progress - a.progress),
    ...learnerPathStore.notStartedPaths
  ]);

  interface UpcomingExerciseCard {
    id: string;
    title: string;
    course: string;
    statusKey: string;
    dueLabel: string;
    isOverdue: boolean;
  }

  const dueDateFormatter = $derived(
    new Intl.DateTimeFormat($locale, { month: 'short', day: 'numeric', year: 'numeric' })
  );

  const upcomingExercises = $derived.by((): UpcomingExerciseCard[] => {
    const statusKeyByState: Record<string, string> = {
      submitted: 'dashboard.exercise_status_in_progress',
      overdue: 'dashboard.exercise_status_overdue',
      open: 'dashboard.exercise_status_not_submitted'
    };
    const now = Date.now();

    return lmsExercisesApi.exercises
      .map((exercise) => {
        const submitted = (exercise.submission?.length ?? 0) > 0;
        const dueTime = exercise.due_by ? new Date(exercise.due_by).getTime() : NaN;
        const isOverdue = !submitted && Number.isFinite(dueTime) && dueTime < now;
        const state = submitted ? 'submitted' : isOverdue ? 'overdue' : 'open';
        const dueLabel = exercise.due_by ? dueDateFormatter.format(new Date(exercise.due_by)) : '';

        return {
          id: exercise.id,
          title: exercise.title,
          course: exercise.lesson?.course?.title ?? '',
          statusKey: statusKeyByState[state] ?? 'dashboard.exercise_status_not_submitted',
          dueLabel,
          isOverdue
        };
      })
      .sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue))
      .slice(0, 5);
  });

  const standaloneCourses = $derived(
    enrolledApi.items.flatMap((item) =>
      item.kind === 'course'
        ? [
            {
              href: getStudentCourseContinuePath(item.data.id),
              title: item.data.title,
              description: item.data.description ?? '',
              coverImage: item.data.logo || undefined,
              lessonCount: item.data.lessonCount ?? 0,
              exerciseCount: item.data.exerciseCount ?? 0,
              progressPercent: item.data.progress ?? 0
            }
          ]
        : []
    )
  );

  const currentLearningCards = $derived.by(() => {
    const paths = gridPaths.slice(0, 3);
    const courseSlots = Math.max(0, 3 - paths.length);

    return { paths, courses: standaloneCourses.slice(0, courseSlots) };
  });

  const pathLabels = $derived<LearningPathCardLabels>({
    badge: $t('learningPath.badge.learning_path'),
    course: $t('learningPath.card.course'),
    courses: $t('learningPath.card.courses'),
    certificateEarned: $t('learningPath.card.certificate_earned'),
    adminContinueSetup: $t('learningPath.admin.continue_setup'),
    adminManage: $t('learningPath.admin.manage'),
    viewCertificate: $t('learningPath.card.view_certificate'),
    viewPath: $t('learningPath.hero.view_path'),
    startLearning: $t('learningPath.hero.start_learning'),
    continueLearning: $t('learningPath.hero.continue_learning'),
    statusDraft: $t('learningPath.status.draft'),
    statusActive: $t('learningPath.status.active'),
    statusArchived: $t('learningPath.status.archived'),
    progressLabel: $t('learningPath.progress.label'),
    of: $t('learningPath.card.of'),
    coursesCompleted: $t('learningPath.hero.courses_completed'),
    earnedOn: $t('certificates.earned_on'),
    addFirstCourse: $t('learningPath.card.add_first_course'),
    moreCourses: $t('learningPath.card.more_courses')
  });

  const courseCardLabels = $derived<CourseCardLabels>({
    courseBadge: $t('learningPath.badge.course'),
    lesson: $t('learningPath.card.lesson'),
    lessons: $t('learningPath.card.lessons'),
    exercise: $t('learningPath.card.exercise'),
    exercises: $t('learningPath.card.exercises'),
    completedLabel: $t('learningPath.course.completed_label'),
    progressLabel: $t('learningPath.progress.label'),
    earnedOn: $t('certificates.earned_on'),
    partOf: $t('learningPath.course.part_of'),
    learnMore: $t('courses.course_card.learn_more'),
    continueCourse: $t('learningPath.course.continue_course'),
    reviewCourse: $t('learningPath.course.review_course'),
    viewCertificate: $t('learningPath.card.view_certificate'),
    manage: $t('learningPath.admin.manage'),
    published: $t('courses.course_card.published'),
    unpublished: $t('courses.course_card.unpublished'),
    students: $t('courses.course_card.students')
  });

  $effect(() => {
    if (!$profile.id || !$currentOrg.id) return;

    coursesApi.getEnrolledCourses();
    coursesApi.getRecommendedCourses({ limit: 3 });
    lmsExercisesApi.fetchLMSExercises($currentOrg.id);
    enrolledApi.fetchEnrolled({ status: 'all', limit: 50 });
    learnerPathStore.ensureLoadedFor($currentOrg.id, $profile.id).finally(() => {
      learnerPathStore.loadExplorePaths();
    });
  });

  function getCourseCompletedItems(course: EnrolledCourse) {
    const exercisesCompleted =
      'exercisesCompleted' in course && typeof course.exercisesCompleted === 'number' ? course.exercisesCompleted : 0;
    const activitiesCompleted =
      'activitiesCompleted' in course && typeof course.activitiesCompleted === 'number'
        ? course.activitiesCompleted
        : 0;

    return (course.progressRate || 0) + exercisesCompleted + activitiesCompleted;
  }

  function getCourseTotalItems(course: EnrolledCourse) {
    const progressCounts = getCourseProgressCounts(course);
    return progressCounts.lessons + progressCounts.exercises + progressCounts.activities;
  }

  function getHighlightedCourses(courses: EnrolledCourse[]) {
    return [...courses]
      .sort(
        (leftCourse, rightCourse) =>
          getStudentCourseProgressPercent(rightCourse) - getStudentCourseProgressPercent(leftCourse)
      )
      .slice(0, 1);
  }

  function gotoCourse(id: string | undefined) {
    if (!id) return;

    goto(getStudentCourseContinuePath(id));
  }

  function gotoCourseCertificates(id: string | undefined) {
    if (!id) return;

    goto(`/courses/${id}/certificates`);
  }

  function showPublishedPublicCourseLinks(course: EnrolledCourse | null) {
    if (!course || course.type !== 'PUBLIC') {
      return false;
    }

    const publicSlug = typeof course.slug === 'string' ? course.slug : '';

    if (!publicSlug.trim()) {
      return false;
    }

    return !!course.isPublished;
  }

  function openPublicCoursePage(course: EnrolledCourse | null) {
    if (!course?.id || !showPublishedPublicCourseLinks(course)) {
      return;
    }

    const publicSlug = typeof course.slug === 'string' ? course.slug : '';

    openCoursePreview({
      courseId: course.id,
      courseSlug: publicSlug,
      currentOrgDomain: $currentOrgDomain
    });
  }

  async function copyPublicCourseLink(course: EnrolledCourse | null) {
    if (!course || !showPublishedPublicCourseLinks(course)) {
      return;
    }

    const publicSlug = typeof course.slug === 'string' ? course.slug : '';

    await copyPublicCoursePageUrl(publicSlug, $currentOrgDomain);
  }

  function openCoursePreviewModal(course: RecommendedCourses[number]) {
    selectedCourse = course;
    previewOpen = true;
  }

  function explorePathMeta(path: { courseCount: number }) {
    return `${$t('learningPath.badge.learning_path')} · ${path.courseCount} ${$t('learningPath.card.courses')}`;
  }
</script>

<div class="space-y-6 pb-8">
  <BlurFade delay={0.05} once>
    <section class="ui:border-primary/20 ui:bg-primary/10 rounded border p-4 md:p-6">
      <div class="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div class="max-w-xl space-y-2">
          <p class="ui:text-primary text-xs font-semibold tracking-[0.18em] uppercase">
            {#if shouldShowCertificateHero}
              {$t('dashboard.get_your_certificate')}
            {:else}
              {$t('dashboard.pick_up_where_you_left_off')}
            {/if}
          </p>
          <h2 class="text-xl font-semibold tracking-tight">
            {#if currentCourse}
              {currentCourse.title}
            {:else}
              {$t('dashboard.learning_awaits_you')}
            {/if}
          </h2>
        </div>

        <div class="flex shrink-0 flex-wrap items-center gap-2">
          {#if currentCourse && showPublishedPublicCourseLinks(currentCourse)}
            <IconButton
              variant="outline"
              onclick={() => openPublicCoursePage(currentCourse)}
              tooltip={$t('courses.course_card.context_menu.open_public_course')}
              aria-label={$t('courses.course_card.context_menu.open_public_course')}
            >
              <ExternalLinkIcon class="size-4" />
            </IconButton>
            <IconButton
              variant="outline"
              onclick={() => void copyPublicCourseLink(currentCourse)}
              tooltip={$t('courses.course_card.context_menu.copy_course_url')}
              aria-label={$t('courses.course_card.context_menu.copy_course_url')}
            >
              <CopyIcon class="size-4" />
            </IconButton>
          {/if}
          <Button
            variant="outline"
            testId="lms-dashboard-hero-action"
            class="shrink-0"
            onclick={() =>
              currentCourse
                ? shouldShowCertificateHero
                  ? gotoCourseCertificates(currentCourse.id)
                  : gotoCourse(currentCourse.id)
                : goto('/lms/explore')}
          >
            {#if currentCourse}
              {#if shouldShowCertificateHero}
                {$t('dashboard.my_certificate')}
              {:else}
                {$t('dashboard.continue_learning')}
              {/if}
            {:else}
              {$t('dashboard.view_courses')}
            {/if}
          </Button>
        </div>
      </div>
    </section>
  </BlurFade>

  <section class="grid grid-cols-1 gap-4 md:grid-cols-3">
    <div class="ui:transition-colors hover:ui:border-ring flex items-center gap-4 rounded-xl border p-4">
      <div class="ui:bg-primary/10 ui:text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
        <TargetIcon class="custom size-5" />
      </div>
      <div class="min-w-0">
        <p class="ui:text-muted-foreground text-xs font-medium">{$t('dashboard.progress')}</p>
        <p class="tnum text-2xl font-semibold">{progressPercentage}%</p>
        <p class="ui:text-muted-foreground truncate text-xs">
          {$t('dashboard.items_done', { completed: totalCompleted, total: totalLessons })}
        </p>
      </div>
    </div>

    <div class="ui:border ui:transition-colors hover:ui:border-ring flex items-center gap-4 rounded-xl p-4">
      <div class="ui:bg-primary/10 ui:text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
        <BookOpenIcon class="custom size-5" />
      </div>
      <div class="min-w-0">
        <p class="ui:text-muted-foreground text-xs font-medium">{$t('dashboard.enrolled')}</p>
        <p class="tnum text-2xl font-semibold">{coursesApi.enrolledCourses.length}</p>
        <p class="ui:text-muted-foreground truncate text-xs">
          {inProgressCourses.length}
          {$t('learningPath.enrollment.in_progress')}
        </p>
      </div>
    </div>

    <div class="ui:transition-colors hover:ui:border-ring flex items-center gap-4 rounded-xl border p-4">
      <div
        class="ui:bg-emerald-500/10 ui:text-emerald-600 flex size-10 shrink-0 items-center justify-center rounded-lg"
      >
        <CheckCircle2Icon class="custom size-5" />
      </div>
      <div class="min-w-0">
        <p class="ui:text-muted-foreground text-xs font-medium">{$t('dashboard.completed')}</p>
        <p class="tnum text-2xl font-semibold">{completedCourses.length}</p>
        <p class="ui:text-muted-foreground truncate text-xs">
          {$t('dashboard.completed_of', {
            completed: completedCourses.length,
            total: coursesApi.enrolledCourses.length
          })}
        </p>
      </div>
    </div>
  </section>

  <section class="space-y-4">
    <div class="flex items-center justify-between">
      <h2 class="ui:text-muted-foreground text-sm font-semibold tracking-[0.14em] uppercase">
        {$t('dashboard.currently_learning')}
      </h2>
      <Button variant="outline" size="sm" onclick={() => goto('/lms/mylearning')}>
        {$t('dashboard.view_more')}
        <ArrowRightIcon class="size-3.5" />
      </Button>
    </div>

    {#if learnerPathStore.isLoading}
      <div class="ui:text-muted-foreground flex items-center justify-center py-16">
        <Spinner class="size-6" />
      </div>
    {:else if currentLearningCards.paths.length > 0 || currentLearningCards.courses.length > 0}
      <div class="grid grid-cols-1 gap-4 ps-2 sm:grid-cols-2 lg:grid-cols-3">
        {#each currentLearningCards.paths as path}
          <LearningPathCard
            href={`/lms/paths/${path.publicId ?? path.id}`}
            name={path.name}
            description={path.description ?? ''}
            coverImage={path.coverImage}
            coverImageAlt={path.coverImageAlt}
            courseCount={path.totalItems}
            previewCourses={path.previewCourses}
            progressPercent={path.progress}
            coursesCompleted={path.completedItems}
            certificateEarned={learnerPathStore.hasPathCertificate(path.id)}
            isLMS={true}
            labels={pathLabels}
          >
            {#snippet footer()}
              <PathStatusLine isPaused={path.isPaused} nextDueAt={path.nextDueAt} />
            {/snippet}
          </LearningPathCard>
        {/each}
        {#each currentLearningCards.courses as course}
          <CourseCard
            isLMS
            href={course.href}
            title={course.title}
            description={course.description}
            coverImage={course.coverImage}
            lessonCount={course.lessonCount}
            exerciseCount={course.exerciseCount}
            progressPercent={course.progressPercent}
            labels={courseCardLabels}
          />
        {/each}
      </div>
    {:else}
      <div class="ui:bg-card rounded border p-4">
        <Empty title={$t('dashboard.no_courses')} description={$t('dashboard.start_course')} icon={BookOpenIcon} />
      </div>
    {/if}
  </section>

  <div class="mt-10 grid items-start gap-6 lg:grid-cols-2">
    <section class="space-y-4">
      <div class="flex h-8 items-center justify-between">
        <h2 class="ui:text-muted-foreground text-sm font-semibold tracking-[0.14em] uppercase">
          {$t('dashboard.upcoming_exercises')}
        </h2>
        <Button variant="outline" size="sm" onclick={() => goto('/lms/exercises')}>
          {$t('dashboard.view_more')}
          <ArrowRightIcon class="size-3.5" />
        </Button>
      </div>

      {#if upcomingExercises.length > 0}
        <div class="ui:bg-card divide-y overflow-hidden rounded border p-5">
          {#each upcomingExercises as exercise (exercise.id)}
            <div class="flex items-center gap-3 py-[11px]">
              <div
                class="ui:flex ui:size-8 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-md {exercise.isOverdue
                  ? 'ui:bg-destructive ui:text-white'
                  : 'ui:bg-primary/10 ui:text-primary'}"
              >
                {#if exercise.isOverdue}
                  <AlertCircleIcon class="custom size-[15px] text-white" />
                {:else}
                  <SquareCheckBig class="custom size-[15px]" />
                {/if}
              </div>
              <div class="min-w-0 flex-1">
                <p class="truncate text-[13.5px] font-medium">{exercise.title}</p>
                <p class="ui:text-muted-foreground mt-px truncate text-xs">
                  {exercise.course} · {$t(exercise.statusKey)}
                </p>
              </div>
              <span
                class="shrink-0 text-xs whitespace-nowrap {exercise.isOverdue
                  ? 'ui:text-destructive'
                  : 'ui:text-muted-foreground'} tnum">{exercise.dueLabel}</span
              >
            </div>
          {/each}
        </div>
      {:else}
        <div class="ui:bg-card rounded border p-4">
          <Empty
            icon={ClipboardListIcon}
            title={$t('dashboard.no_exercises')}
            description={$t('dashboard.no_exercises_description')}
          />
        </div>
      {/if}
    </section>

    <section class="space-y-4">
      <div class="flex h-8 items-center justify-between">
        <h2 class="ui:text-muted-foreground text-sm font-semibold tracking-[0.14em] uppercase">
          {$t('dashboard.explore_something_new')}
        </h2>
        <Button variant="outline" size="sm" onclick={() => goto('/lms/explore')}>
          {$t('dashboard.view_more')}
          <ArrowRightIcon class="size-3.5" />
        </Button>
      </div>

      <div class="ui:bg-card divide-y overflow-hidden rounded border">
        {#each learnerPathStore.explorePaths as path}
          <a href={path.href} class="ui:transition-colors hover:ui:bg-muted/60 flex items-center gap-3 p-3">
            <div class="ui:bg-primary/10 ui:text-primary flex size-8 shrink-0 items-center justify-center rounded-md">
              <PathIcon size={16} />
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{path.name}</p>
              <p class="ui:text-muted-foreground truncate text-xs">{explorePathMeta(path)}</p>
            </div>
            <span class="ui:font-medium ui:text-primary inline-flex shrink-0 items-center gap-1 text-xs">
              {$t('learningPath.hero.view_path')}
              <ArrowRightIcon class="custom size-3.5" />
            </span>
          </a>
        {/each}
        {#each coursesApi.recommendedCourses as course}
          <button
            type="button"
            class="hover:ui:bg-muted/60 flex w-full items-center gap-3 p-3 text-left transition-colors"
            onclick={() => openCoursePreviewModal(course)}
          >
            <div class="ui:bg-primary/10 ui:text-primary flex size-8 shrink-0 items-center justify-center rounded-md">
              <BookOpenIcon class="custom size-4" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{course.title}</p>
              <p class="ui:text-muted-foreground truncate text-xs">
                {`${$t('learningPath.badge.course')} · ${
                  getCourseContentSummaryLabels(course, $t).contentSummary ??
                  $t('dashboard.explore_lessons_count', { count: course.lessonCount })
                }`}
              </p>
            </div>
            <span class="ui:text-primary inline-flex shrink-0 items-center gap-1 text-xs font-medium">
              {$t('course.navItem.landing_page.start_course')}
              <ArrowRightIcon class="custom size-3.5" />
            </span>
          </button>
        {/each}
        {#if learnerPathStore.explorePaths.length === 0 && coursesApi.recommendedCourses.length === 0}
          <div class="p-4">
            <Empty
              icon={BookOpenIcon}
              title={$t('dashboard.no_recommendations')}
              description={$t('dashboard.no_recommendations_description')}
            />
          </div>
        {/if}
      </div>
    </section>
  </div>

  {#if selectedCourse}
    <CoursePreviewModal course={selectedCourse} bind:open={previewOpen} />
  {/if}
</div>

<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import * as Page from '@cio/ui/base/page';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { Empty } from '@cio/ui/custom/empty';
  import { Search } from '@cio/ui/custom/search';
  import { SortPopover, ViewToggle } from '$features/ui';
  import { PathIcon } from '@cio/ui/custom/moving-icons';
  import { CourseCard, LearningPathCard, type CourseCardLabels, type LearningPathCardLabels } from '@cio/ui';
  import { t } from '$lib/utils/functions/translations';
  import {
    getCourseTypeBadgeMeta,
    getCourseVisibilityBadgeMeta,
    toCourseCardBadge
  } from '$features/course/utils/course-card-badges';
  import { coursesApi } from '$features/course/api';
  import { profile } from '$lib/utils/store/user';
  import { currentOrg } from '$lib/utils/store/org';
  import { getStudentCourseProgressPercent, isStudentCourseComplete } from '$features/course/utils/compliance-utils';
  import { learnerPathStore } from '../api/learning-path.svelte';
  import type { EnrolledPath } from '$features/lms/utils/types';
  import type { CourseLibraryItem, CourseStatus, LearningPathView } from '../components/types';
  import CurrentlyLearningHero from '../components/currently-learning-hero.svelte';
  import LearningPathRow from '../components/learning-path-row.svelte';
  import CourseLibraryRow from '../components/course-library-row.svelte';
  import PathStatusLine from '../components/path-status-line.svelte';

  type LibraryEntry = { kind: 'path'; path: EnrolledPath } | { kind: 'course'; item: CourseLibraryItem };

  type SortKey = 'name' | 'progress' | '';

  const STATUS_OPTIONS: { value: CourseStatus | 'ALL'; label: string }[] = [
    { value: 'ALL', label: 'learningPath.toolbar.all' },
    { value: 'NOT_STARTED', label: 'learningPath.enrollment.not_started' },
    { value: 'IN_PROGRESS', label: 'learningPath.enrollment.in_progress' },
    { value: 'COMPLETED', label: 'learningPath.enrollment.completed' }
  ];

  let status = $state<CourseStatus | 'ALL'>('ALL');
  let view = $state<LearningPathView>('grid');
  let searchValue = $state('');
  let sortKey = $state<SortKey>('');
  let selectedOrder = $state<'asc' | 'desc'>('asc');

  const sortOptions = $derived([
    { value: 'name', label: $t('courses.course_filter.name') },
    { value: 'progress', label: $t('learningPath.progress.label') }
  ]);

  const hasActiveFilters = $derived(status !== 'ALL' || sortKey !== '');

  onMount(() => {
    const storedView = localStorage.getItem('courseView');
    if (storedView === 'grid' || storedView === 'list') view = storedView;
  });

  function setViewPreference(preference: LearningPathView) {
    view = preference;
    if (browser) localStorage.setItem('courseView', preference);
  }

  function clearFilters() {
    status = 'ALL';
    sortKey = '';
    selectedOrder = 'asc';
  }

  $effect(() => {
    if (!$profile.id || !$currentOrg.id) return;

    learnerPathStore.ensureLoadedFor($currentOrg.id, $profile.id);
    coursesApi.getEnrolledCourses({ nonPathOnly: true });
  });

  const isLoading = $derived(learnerPathStore.isLoading && learnerPathStore.enrolledPaths.length === 0);

  const pathCompletionProgress = $derived((path: EnrolledPath) => {
    return {
      progressPercent: path.progress,
      coursesCompleted: path.completedItems,
      courseCount: path.totalItems
    };
  });

  const matchesSearch = (text: string) => !searchValue || text.toLowerCase().includes(searchValue.toLowerCase());

  const filteredPaths = $derived(
    learnerPathStore.unfinishedPaths.filter((path) => {
      if (status !== 'ALL' && learnerPathStore.getPathStatus(path) !== status) return false;

      return matchesSearch(path.name);
    })
  );

  const standaloneCourseItems = $derived.by<CourseLibraryItem[]>(() =>
    coursesApi.enrolledCourses.map((course) => {
      const progressPercent = isStudentCourseComplete(course) ? 100 : getStudentCourseProgressPercent(course);
      const state: CourseStatus = isStudentCourseComplete(course)
        ? 'COMPLETED'
        : progressPercent > 0
          ? 'IN_PROGRESS'
          : 'NOT_STARTED';

      return {
        id: course.id,
        title: course.title,
        description: course.description ?? '',
        coverImage: course.logo || undefined,
        status: state,
        progressPercent,
        progressRate: course.progressRate ?? 0,
        partOfPath: null,
        href: `/courses/${course.id}/lessons?next=true`,
        lessonCount: course.lessonCount ?? undefined,
        exerciseCount: course.exerciseCount ?? undefined,
        courseType: course.type ?? undefined
      };
    })
  );

  const filteredCourses = $derived(
    standaloneCourseItems.filter((item) => {
      if (status !== 'ALL' && item.status !== status) return false;

      return matchesSearch(item.title);
    })
  );

  const combinedItems = $derived.by<LibraryEntry[]>(() => {
    const entries: LibraryEntry[] = [
      ...filteredPaths.map((path) => ({ kind: 'path' as const, path })),
      ...filteredCourses.map((item) => ({ kind: 'course' as const, item }))
    ];
    if (!sortKey) return sortByNextDue(entries);

    const direction = selectedOrder === 'asc' ? 1 : -1;
    const entryName = (entry: LibraryEntry) => (entry.kind === 'path' ? entry.path.name : entry.item.title);
    const entryProgress = (entry: LibraryEntry) =>
      entry.kind === 'path' ? (entry.path.progress ?? 0) : entry.item.progressPercent;

    return entries.sort((a, b) =>
      sortKey === 'name'
        ? direction * entryName(a).localeCompare(entryName(b))
        : direction * (entryProgress(a) - entryProgress(b))
    );
  });

  function entryDueTime(entry: LibraryEntry): number {
    if (entry.kind !== 'path' || !entry.path.nextDueAt) return Number.POSITIVE_INFINITY;

    return new Date(entry.path.nextDueAt).getTime();
  }

  function sortByNextDue(entries: LibraryEntry[]): LibraryEntry[] {
    return entries
      .map((entry, index) => ({ entry, index, dueTime: entryDueTime(entry) }))
      .sort((left, right) => left.dueTime - right.dueTime || left.index - right.index)
      .map(({ entry }) => entry);
  }

  const hasAnyItem = $derived(learnerPathStore.unfinishedPaths.length > 0 || standaloneCourseItems.length > 0);

  const activePath = $derived(learnerPathStore.activePath);

  const activeCourse = $derived(
    standaloneCourseItems
      .filter((item) => item.status === 'IN_PROGRESS')
      .sort((a, b) => b.progressPercent - a.progressPercent)[0] ?? null
  );

  const heroType = $derived.by<'path' | 'course' | null>(() => {
    const activePathCompleted = activePath ? learnerPathStore.getPathStatus(activePath) === 'COMPLETED' : false;

    if (activePath && activeCourse) {
      if (activePathCompleted) return 'course';

      const pathProgress = activePath.progress ?? 0;
      return pathProgress >= activeCourse.progressPercent ? 'path' : 'course';
    }
    if (activePath) return 'path';
    if (activeCourse) return 'course';
    return null;
  });

  const courseLessonsLabel = $derived.by(() => {
    if (!activeCourse) return '';

    const done = activeCourse.progressRate ?? 0;
    const total = activeCourse.lessonCount ?? 0;
    if (!total) return '';

    return `${done} ${$t('learningPath.card.of')} ${total} ${$t('learningPath.enrollment.lessons_label')}`;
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
    addFirstCourse: $t('learningPath.card.add_first_course'),
    moreCourses: $t('learningPath.card.more_courses'),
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

  const learningPathCardLabels = $derived<LearningPathCardLabels>({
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
    earnedOn: $t('certificates.earned_on')
  });
</script>

{#if isLoading}
  <div class="flex min-h-64 items-center justify-center">
    <Spinner />
  </div>
{:else}
  {#if heroType === 'path' && activePath}
    <section class="mb-5">
      <div class="mb-2 flex items-center justify-between">
        <h2 class="text-base font-semibold">{$t('learningPath.my_learning.currently_learning')}</h2>
      </div>
      <CurrentlyLearningHero
        variant="path"
        pathId={activePath.id}
        name={activePath.name}
        coverImage={activePath.coverImage}
        coverImageAlt={activePath.coverImageAlt}
        isPaused={activePath.isPaused}
        nextDueAt={activePath.nextDueAt}
        courseCount={pathCompletionProgress(activePath).courseCount}
        progressPercent={pathCompletionProgress(activePath).progressPercent}
        coursesCompleted={pathCompletionProgress(activePath).coursesCompleted}
        href={`/lms/paths/${activePath.publicId ?? activePath.id}`}
      />
    </section>
  {:else if heroType === 'course' && activeCourse}
    <section class="mb-5">
      <div class="mb-2 flex items-center justify-between">
        <h2 class="text-base font-semibold">{$t('learningPath.my_learning.currently_learning')}</h2>
      </div>
      <CurrentlyLearningHero
        variant="course"
        title={activeCourse.title}
        href={activeCourse.href}
        coverImage={activeCourse.coverImage}
        progressPercent={activeCourse.progressPercent}
        lessonsLabel={courseLessonsLabel}
      />
    </section>
  {/if}

  {#if hasAnyItem}
    <section>
      <Page.BodyHeader align="right" class="mb-4 p-0!">
        <Search
          class="max-w-sm flex-1 border md:w-2/3"
          placeholder={$t('explore.search_placeholder')}
          bind:value={searchValue}
        />
        <SortPopover {sortOptions} bind:sortKey bind:selectedOrder {hasActiveFilters} onClearFilters={clearFilters}>
          {#snippet additionalContent()}
            <div class="space-y-2">
              <p class="ui:text-muted-foreground text-xs font-semibold uppercase">
                {$t('learningPath.toolbar.status')}
              </p>
              <div class="flex flex-wrap gap-2">
                {#each STATUS_OPTIONS as option (option.value)}
                  <Button
                    type="button"
                    size="sm"
                    variant={status === option.value ? 'secondary' : 'outline'}
                    onclick={() => (status = option.value)}>{$t(option.label)}</Button
                  >
                {/each}
              </div>
            </div>
          {/snippet}
        </SortPopover>
        <ViewToggle {view} onChange={setViewPreference} />
      </Page.BodyHeader>

      {#if combinedItems.length === 0}
        <Empty
          icon={PathIcon}
          title={$t('learningPath.empty.library_no_results_title')}
          description={$t('learningPath.empty.library_no_results_description')}
        />
      {:else if view === 'grid'}
        <div class="grid grid-cols-1 gap-4 ps-2 sm:grid-cols-2 xl:grid-cols-3">
          {#each combinedItems as entry (entry.kind === 'path' ? entry.path.id : entry.item.id)}
            {#if entry.kind === 'path'}
              <LearningPathCard
                isLMS
                href={`/lms/paths/${entry.path.publicId ?? entry.path.id}`}
                name={entry.path.name}
                description={entry.path.description ?? ''}
                coverImage={entry.path.coverImage}
                coverImageAlt={entry.path.coverImageAlt}
                courseCount={pathCompletionProgress(entry.path).courseCount}
                previewCourses={entry.path.previewCourses}
                progressPercent={pathCompletionProgress(entry.path).progressPercent}
                coursesCompleted={pathCompletionProgress(entry.path).coursesCompleted}
                certificateEarned={learnerPathStore.hasPathCertificate(entry.path.id)}
                labels={learningPathCardLabels}
              >
                {#snippet footer()}
                  <PathStatusLine isPaused={entry.path.isPaused} nextDueAt={entry.path.nextDueAt} />
                {/snippet}
              </LearningPathCard>
            {:else}
              <CourseCard
                isLMS
                href={entry.item.href}
                title={entry.item.title}
                description={entry.item.description}
                coverImage={entry.item.coverImage}
                typeBadge={toCourseCardBadge(getCourseTypeBadgeMeta(entry.item.courseType), $t)}
                visibilityBadge={toCourseCardBadge(getCourseVisibilityBadgeMeta(entry.item.courseType), $t)}
                status={entry.item.status}
                progressPercent={entry.item.progressPercent}
                lessonCount={entry.item.lessonCount}
                exerciseCount={entry.item.exerciseCount}
                labels={courseCardLabels}
              />
            {/if}
          {/each}
        </div>
      {:else}
        <div class="flex flex-col divide-y rounded-md border">
          {#each combinedItems as entry (entry.kind === 'path' ? entry.path.id : entry.item.id)}
            {#if entry.kind === 'path'}
              <LearningPathRow
                pathId={entry.path.id}
                href={`/lms/paths/${entry.path.publicId ?? entry.path.id}`}
                name={entry.path.name}
                description={entry.path.description ?? ''}
                coverImage={entry.path.coverImage}
                coverImageAlt={entry.path.coverImageAlt}
                courseCount={pathCompletionProgress(entry.path).courseCount}
                progressPercent={pathCompletionProgress(entry.path).progressPercent}
                coursesCompleted={pathCompletionProgress(entry.path).coursesCompleted}
                certificateEarned={learnerPathStore.hasPathCertificate(entry.path.id)}
                isPaused={entry.path.isPaused}
                nextDueAt={entry.path.nextDueAt}
              />
            {:else}
              <CourseLibraryRow
                href={entry.item.href}
                title={entry.item.title}
                description={entry.item.description}
                coverImage={entry.item.coverImage}
                status={entry.item.status}
                progressPercent={entry.item.progressPercent}
                lessonCount={entry.item.lessonCount}
                exerciseCount={entry.item.exerciseCount}
                courseType={entry.item.courseType}
              />
            {/if}
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  {#if !hasAnyItem}
    <Empty
      icon={PathIcon}
      title={$t('learningPath.empty.library_empty_title')}
      description={$t('learningPath.empty.library_empty_description')}
    />
  {/if}
{/if}

<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { browser } from '$app/environment';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import * as Page from '@cio/ui/base/page';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Empty } from '@cio/ui/custom/empty';
  import { Search } from '@cio/ui/custom/search';
  import { SortPopover, ViewToggle } from '$features/ui';
  import { PathIcon } from '@cio/ui/custom/moving-icons';
  import PendingInvitationsBanner from '$features/invite/components/pending-invitations-banner.svelte';
  import { CourseCard, LearningPathCard, type CourseCardLabels, type LearningPathCardLabels } from '@cio/ui';
  import { ENROLLED_DEFAULT_ORDER, ENROLLED_SORT_BY, type TEnrolledSortBy } from '@cio/utils/validation/organization';
  import { t } from '$lib/utils/functions/translations';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';
  import { CourseCardLoader } from '$features/course/components';
  import {
    getCourseTypeBadgeMeta,
    getCourseVisibilityBadgeMeta,
    toCourseCardBadge
  } from '$features/course/utils/course-card-badges';
  import { currentOrg } from '$lib/utils/store/org';
  import { snackbar } from '$features/ui/snackbar/store';
  import { currentlyLearningFeed, myLearningFeed, toEnrolledScopeQuery } from '$features/lms/api/enrolled.svelte';
  import { pendingInvitationsApi } from '$features/invite/api/pending-invitations.svelte';
  import { isListFor } from '$lib/utils/functions/list-scope';
  import type { EnrolledItem, EnrolledPath } from '$features/lms/utils/types';
  import { toCourseLibraryItem } from '../utils/course-library';
  import {
    DEFAULT_MY_LEARNING_FILTERS,
    DEFAULT_MY_LEARNING_SORT,
    buildMyLearningSearchParams,
    hasActiveMyLearningFilters,
    isUnfilteredMyLearning,
    mergeMyLearningSearchParams,
    parseMyLearningFilters,
    toEnrolledQuery
  } from '../utils/my-learning-filters';
  import type { MyLearningFilters } from '../utils/types';
  import type { LearningPathView } from '../components/types';
  import CurrentlyLearningHero from '../components/currently-learning-hero.svelte';
  import LearningPathRow from '../components/learning-path-row.svelte';
  import CourseLibraryRow from '../components/course-library-row.svelte';
  import PathStatusLine from '../components/path-status-line.svelte';

  const SKELETON_COUNT = [0, 1, 2];

  const STATUS_OPTIONS: { value: MyLearningFilters['status']; label: string }[] = [
    { value: 'all', label: 'learningPath.toolbar.all' },
    { value: 'not_started', label: 'learningPath.enrollment.not_started' },
    { value: 'in_progress', label: 'learningPath.enrollment.in_progress' }
  ];

  const SORT_LABEL_KEYS: Record<TEnrolledSortBy, string> = {
    recent: 'learningPath.my_learning.sort_recent',
    name: 'courses.course_filter.name',
    progress: 'learningPath.progress.label',
    enrolled: 'learningPath.my_learning.sort_enrolled'
  };

  let view = $state<LearningPathView>('grid');
  let loadedListKey = '';
  let loadedHeroKey = '';

  const filters = $derived(parseMyLearningFilters(page.url.searchParams));

  const search = new DebouncedSearch({
    initial: untrack(() => filters.search),
    onApply: (nextSearch) => void navigateWithFilters({ ...filters, search: nextSearch })
  });

  const sortOptions = $derived(ENROLLED_SORT_BY.map((sort) => ({ value: sort, label: $t(SORT_LABEL_KEYS[sort]) })));

  const enrolledQuery = $derived(toEnrolledQuery(filters));
  const requestedScopeQuery = $derived(toEnrolledScopeQuery(enrolledQuery));
  const items = $derived(myLearningFeed.items);
  const isUnfiltered = $derived(isUnfilteredMyLearning(filters));
  const isCurrentList = $derived(
    isListFor(myLearningFeed.scope, { orgId: $currentOrg.id, query: requestedScopeQuery })
  );
  const isLibraryEmpty = $derived(isCurrentList && items?.length === 0 && isUnfiltered && !myLearningFeed.loadFailed);

  const heroItem = $derived(currentlyLearningFeed.loadFailed ? null : (currentlyLearningFeed.items?.[0] ?? null));
  const heroCourse = $derived(heroItem?.kind === 'course' ? toCourseLibraryItem(heroItem.data) : null);
  const heroPath = $derived(heroItem?.kind === 'learning_path' ? heroItem.data : null);

  const heroLessonsLabel = $derived.by(() => {
    if (!heroCourse?.lessonCount) return '';

    return `${heroCourse.progressRate ?? 0} ${$t('learningPath.card.of')} ${heroCourse.lessonCount} ${$t('learningPath.enrollment.lessons_label')}`;
  });

  onMount(() => {
    const storedView = localStorage.getItem('courseView');
    if (storedView === 'grid' || storedView === 'list') view = storedView;
  });

  onDestroy(() => {
    search.destroy();
  });

  $effect(() => {
    const urlSearch = filters.search;
    untrack(() => search.sync(urlSearch));
  });

  $effect(() => {
    const organizationId = $currentOrg.id;
    const joinGeneration = pendingInvitationsApi.joinGeneration;
    if (!organizationId) return;

    const filterParams = buildMyLearningSearchParams(filters).toString();
    const listKey = `${organizationId}?${filterParams}#${joinGeneration}`;
    if (listKey === loadedListKey) return;

    loadedListKey = listKey;
    void myLearningFeed.load(organizationId, enrolledQuery);
  });

  $effect(() => {
    const organizationId = $currentOrg.id;
    const joinGeneration = pendingInvitationsApi.joinGeneration;
    if (!organizationId) return;

    const heroKey = `${organizationId}#${joinGeneration}`;
    if (heroKey === loadedHeroKey) return;

    loadedHeroKey = heroKey;
    void currentlyLearningFeed.load(organizationId, { status: 'in_progress', limit: 1 });
  });

  async function navigateWithFilters(next: MyLearningFilters) {
    if (!browser) return;

    const query = mergeMyLearningSearchParams(page.url.searchParams, next).toString();
    const href = resolve(query ? `${page.url.pathname}?${query}` : page.url.pathname, {});

    try {
      await goto(href, { replaceState: true, keepFocus: true, noScroll: true });
    } catch (error) {
      console.error('navigateWithFilters error:', error);
      search.sync(filters.search);
      snackbar.error('learningPath.my_learning.filter_failed');
    }
  }

  function handleSortChange(sort: string) {
    const nextSort = ENROLLED_SORT_BY.find((value) => value === sort);
    if (!nextSort) return;

    void navigateWithFilters({ ...filters, sort: nextSort, order: ENROLLED_DEFAULT_ORDER[nextSort] });
  }

  function handleOrderChange(order: 'asc' | 'desc') {
    void navigateWithFilters({ ...filters, order });
  }

  function handleStatusChange(status: MyLearningFilters['status']) {
    void navigateWithFilters({ ...filters, status });
  }

  function clearFilters() {
    void navigateWithFilters({ ...DEFAULT_MY_LEARNING_FILTERS, search: filters.search });
  }

  function retryLoad() {
    const organizationId = $currentOrg.id;
    if (!organizationId) return;

    void myLearningFeed.load(organizationId, enrolledQuery);
  }

  function setViewPreference(preference: LearningPathView) {
    view = preference;
    if (browser) localStorage.setItem('courseView', preference);
  }

  function itemKey(item: EnrolledItem) {
    return `${item.kind}:${item.data.id}`;
  }

  function pathHref(path: EnrolledPath) {
    return `/lms/paths/${path.publicId ?? path.id}`;
  }

  function entryDueTime(entry: EnrolledItem): number {
    if (entry.kind !== 'learning_path' || !entry.data.nextDueAt) return Number.POSITIVE_INFINITY;

    return new Date(entry.data.nextDueAt).getTime();
  }

  function sortByNextDue(entries: EnrolledItem[]): EnrolledItem[] {
    return entries
      .map((entry, index) => ({ entry, index, dueTime: entryDueTime(entry) }))
      .sort((left, right) => left.dueTime - right.dueTime || left.index - right.index)
      .map(({ entry }) => entry);
  }

  const sortedItems = $derived.by(() => {
    if (!items || filters.sort !== DEFAULT_MY_LEARNING_SORT) return items;

    return sortByNextDue(items);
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
    earnedOn: $t('certificates.earned_on'),
    addFirstCourse: $t('learningPath.card.add_first_course'),
    moreCourses: $t('learningPath.card.more_courses')
  });
</script>

<PendingInvitationsBanner />

{#if heroPath || heroCourse}
  <section class="mb-5">
    <div class="mb-2 flex items-center justify-between">
      <h2 class="text-base font-semibold">{$t('learningPath.my_learning.currently_learning')}</h2>
    </div>
    {#if heroPath}
      <CurrentlyLearningHero
        variant="path"
        pathId={heroPath.id}
        name={heroPath.name}
        coverImage={heroPath.coverImage}
        coverImageAlt={heroPath.coverImageAlt}
        isPaused={heroPath.isPaused}
        nextDueAt={heroPath.nextDueAt}
        courseCount={heroPath.totalItems}
        progressPercent={heroPath.progress}
        coursesCompleted={heroPath.completedItems}
        href={pathHref(heroPath)}
      />
    {:else if heroCourse}
      <CurrentlyLearningHero
        variant="course"
        title={heroCourse.title}
        href={heroCourse.href}
        coverImage={heroCourse.coverImage}
        progressPercent={heroCourse.progressPercent}
        lessonsLabel={heroLessonsLabel}
      />
    {/if}
  </section>
{/if}

{#if isLibraryEmpty}
  <Empty
    icon={PathIcon}
    title={$t('learningPath.empty.library_empty_title')}
    description={$t('learningPath.empty.library_empty_description')}
  />
{:else}
  <section>
    <Page.BodyHeader align="right" class="mb-4 p-0!">
      <Search
        class="max-w-sm flex-1 border md:w-2/3"
        placeholder={$t('explore.search_placeholder')}
        value={search.draft}
        onValueChange={(nextValue) => search.input(nextValue)}
      />
      <SortPopover
        {sortOptions}
        sortKey={filters.sort}
        selectedOrder={filters.order}
        isFiltering={myLearningFeed.isLoading && !myLearningFeed.isLoadingMore}
        hasActiveFilters={hasActiveMyLearningFilters(filters)}
        onSortKeyChange={handleSortChange}
        onOrderChange={handleOrderChange}
        onClearFilters={clearFilters}
      >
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
                  variant={filters.status === option.value ? 'secondary' : 'outline'}
                  onclick={() => handleStatusChange(option.value)}>{$t(option.label)}</Button
                >
              {/each}
            </div>
          </div>
        {/snippet}
      </SortPopover>
      <ViewToggle {view} onChange={setViewPreference} />
    </Page.BodyHeader>

    {#if myLearningFeed.loadFailed}
      <Empty
        icon={PathIcon}
        title={$t('learningPath.my_learning.load_error_title')}
        description={$t('learningPath.my_learning.load_error_description')}
      >
        <Button onclick={retryLoad} disabled={myLearningFeed.isLoading}>{$t('learningPath.my_learning.retry')}</Button>
      </Empty>
    {:else if !items}
      {#if view === 'grid'}
        <div class="grid-cols-cards grid gap-4 ps-2">
          {#each SKELETON_COUNT as index (index)}
            <CourseCardLoader />
          {/each}
        </div>
      {:else}
        <div class="flex flex-col divide-y rounded-md border">
          {#each SKELETON_COUNT as index (index)}
            <div class="flex items-center gap-4 p-4">
              <Skeleton class="h-16 w-24 rounded-md" />
              <div class="flex flex-1 flex-col gap-2">
                <Skeleton class="h-4 w-1/3" />
                <Skeleton class="h-4 w-2/3" />
              </div>
            </div>
          {/each}
        </div>
      {/if}
    {:else if items.length === 0}
      <Empty
        icon={PathIcon}
        title={$t('learningPath.empty.library_no_results_title')}
        description={$t('learningPath.empty.library_no_results_description')}
      />
    {:else}
      {#if view === 'grid'}
        <div class="grid-cols-cards grid gap-4 ps-2">
          {#each sortedItems as item (itemKey(item))}
            {#if item.kind === 'learning_path'}
              <LearningPathCard
                isLMS
                href={pathHref(item.data)}
                name={item.data.name}
                description={item.data.description ?? ''}
                coverImage={item.data.coverImage}
                coverImageAlt={item.data.coverImageAlt}
                courseCount={item.data.totalItems}
                previewCourses={item.data.previewCourses}
                progressPercent={item.data.progress}
                coursesCompleted={item.data.completedItems}
                labels={learningPathCardLabels}
              >
                {#snippet footer()}
                  <PathStatusLine isPaused={item.data.isPaused} nextDueAt={item.data.nextDueAt} />
                {/snippet}
              </LearningPathCard>
            {:else}
              {@const course = toCourseLibraryItem(item.data)}
              <CourseCard
                isLMS
                href={course.href}
                title={course.title}
                description={course.description}
                coverImage={course.coverImage}
                typeBadge={toCourseCardBadge(getCourseTypeBadgeMeta(course.courseType), $t)}
                visibilityBadge={toCourseCardBadge(getCourseVisibilityBadgeMeta(course.courseType), $t)}
                status={course.status}
                progressPercent={course.progressPercent}
                lessonCount={course.lessonCount}
                exerciseCount={course.exerciseCount}
                labels={courseCardLabels}
              />
            {/if}
          {/each}
        </div>
      {:else}
        <div class="flex flex-col divide-y rounded-md border">
          {#each sortedItems as item (itemKey(item))}
            {#if item.kind === 'learning_path'}
              <LearningPathRow
                pathId={item.data.id}
                href={pathHref(item.data)}
                name={item.data.name}
                description={item.data.description ?? ''}
                coverImage={item.data.coverImage}
                coverImageAlt={item.data.coverImageAlt}
                courseCount={item.data.totalItems}
                progressPercent={item.data.progress}
                coursesCompleted={item.data.completedItems}
                isPaused={item.data.isPaused}
                nextDueAt={item.data.nextDueAt}
              />
            {:else}
              {@const course = toCourseLibraryItem(item.data)}
              <CourseLibraryRow
                href={course.href}
                title={course.title}
                description={course.description}
                coverImage={course.coverImage}
                status={course.status}
                progressPercent={course.progressPercent}
                lessonCount={course.lessonCount}
                exerciseCount={course.exerciseCount}
                courseType={course.courseType}
              />
            {/if}
          {/each}
        </div>
      {/if}

      {#if myLearningFeed.hasMore}
        <div class="mt-6 flex flex-col items-center gap-2">
          {#if myLearningFeed.loadMoreFailed}
            <p class="ui:text-destructive text-sm" role="alert">{$t('learningPath.my_learning.load_more_error')}</p>
          {/if}
          <Button
            variant="outline"
            testId="my-learning-load-more"
            loading={myLearningFeed.isLoadingMore}
            disabled={myLearningFeed.isLoadingFirstPage}
            onclick={() => myLearningFeed.loadMore()}
          >
            {myLearningFeed.loadMoreFailed
              ? $t('learningPath.my_learning.retry')
              : $t('learningPath.listing.load_more')}
          </Button>
        </div>
      {/if}
    {/if}
  </section>
{/if}

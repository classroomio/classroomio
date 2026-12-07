<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Card from '@cio/ui/base/card';
  import { Alert, AlertDescription, AlertTitle } from '@cio/ui/base/alert';
  import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
  import CircleXIcon from '@lucide/svelte/icons/circle-x';
  import { onDestroy, onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import { coursesApi } from '$features/course/api/courses.svelte';
  import { parseCourseListFilters } from '$features/course/utils/course-list-filters';

  import { courseBuildApi } from '../api/course-build.svelte';
  import {
    buildHeadingKey,
    canRetryCourseBuild,
    courseBuildCardBodyKey,
    createdCourseIds,
    hasUnlistedReadyCourse,
    isCourseBuildActive,
    showsCourseBuildCard,
    sourceLabel
  } from '../utils/course-build-utils';
  import CourseBuildProgress from './course-build-progress.svelte';

  const MAX_LIST_REFRESHES = 3;

  let loadedOrgId = '';
  let knownReady: Set<string> | null = null;
  let pendingReady: string[] = [];
  let refreshAttempts = 0;
  let isRefreshing = false;
  let refreshTick = $state(0);
  let now = $state(Date.now());

  const build = $derived(courseBuildApi.latest);
  const site = $derived(build?.sources[0] ? sourceLabel(build.sources[0]) : '');
  const visible = $derived(showsCourseBuildCard(build, now));
  const bodyKey = $derived(build ? courseBuildCardBodyKey(build) : null);
  const waiting = $derived(Boolean(build && isCourseBuildActive(build)));
  const canRetry = $derived(canRetryCourseBuild(build));
  const broken = $derived(build?.status === 'FAILED');
  const filters = $derived(parseCourseListFilters(page.url.searchParams));
  const isFiltered = $derived(
    Boolean(filters.search) ||
      filters.tags.length > 0 ||
      filters.courseType !== 'all' ||
      filters.publishedStatus !== 'all' ||
      filters.pricing !== 'all'
  );

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    knownReady = null;
    pendingReady = [];
    refreshAttempts = 0;
    courseBuildApi.stopWatching();
    courseBuildApi.watchLatest();
  });

  async function refreshCourseList() {
    isRefreshing = true;

    try {
      await invalidateAll();
    } catch (error) {
      console.error('refreshing the course list after a build:', error);
    } finally {
      isRefreshing = false;
      refreshTick++;
    }
  }

  $effect(() => {
    if (!build) return;

    void refreshTick;

    const listedCourseIds = new Set(coursesApi.orgCourses.map((course) => course.id));
    const created = createdCourseIds(build);
    const previous = knownReady;
    const newlyCreated = previous
      ? created.filter((courseId) => !previous.has(courseId))
      : hasUnlistedReadyCourse(build, listedCourseIds, now)
        ? created.filter((courseId) => !listedCourseIds.has(courseId))
        : [];

    knownReady = new Set(created);
    pendingReady = [...new Set([...pendingReady.filter((id) => !listedCourseIds.has(id)), ...newlyCreated])];

    if (!pendingReady.length) {
      refreshAttempts = 0;

      return;
    }

    if (isRefreshing || isFiltered || refreshAttempts >= MAX_LIST_REFRESHES) return;

    refreshAttempts++;
    void refreshCourseList();
  });

  onMount(() => {
    const clock = setInterval(() => {
      now = Date.now();
    }, 60_000);

    return () => clearInterval(clock);
  });

  onDestroy(() => courseBuildApi.stopWatching());
</script>

{#if build && visible && bodyKey}
  {#if waiting}
    <Card.Root class="mb-4 w-full shadow-none" data-testid="course-build-card">
      <Card.Header>
        <Card.Title>{$t(buildHeadingKey(build))}</Card.Title>
        <Card.Description>{$t('course_build.card_body', { site })}</Card.Description>
      </Card.Header>
      <Card.Content>
        <CourseBuildProgress {build} links />
      </Card.Content>
    </Card.Root>
  {:else}
    <div class="mb-4 flex flex-col gap-4" data-testid="course-build-card">
      <Alert variant={broken ? 'destructive' : 'warning'}>
        {#if broken}
          <CircleXIcon aria-hidden="true" />
        {:else}
          <CircleAlertIcon aria-hidden="true" />
        {/if}
        <AlertTitle>{$t(buildHeadingKey(build))}</AlertTitle>
        <AlertDescription>{$t(bodyKey)}</AlertDescription>
      </Alert>

      {#if canRetry}
        <div>
          <Button
            size="sm"
            variant="secondary"
            loading={courseBuildApi.isRetrying}
            disabled={courseBuildApi.isRetrying}
            onclick={() => courseBuildApi.retry()}
            testId="course-build-try-again"
          >
            {$t('course_build.try_again')}
          </Button>
        </div>
      {/if}

      {#if build.sources.length || build.courses.length}
        <CourseBuildProgress {build} links />
      {/if}
    </div>
  {/if}
{/if}

<script lang="ts">
  import type { LearningPathSeriesCourse, LearningPathLandingPageLabels, OrgLandingPageTheme } from './types';
  import { courseLandingTokens } from './course-landing-page.tokens';
  import { DEFAULT_COURSE_BANNER_IMAGE } from '../course-card/constants';
  import { SERIES_RAIL_STEP_MS, seriesRailNodeDelay, seriesRailSegmentDelay } from './series-rail';
  import CheckIcon from '@lucide/svelte/icons/check';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import ChevronUpIcon from '@lucide/svelte/icons/chevron-up';
  import LockIcon from '@lucide/svelte/icons/lock';
  import { defaultLearningPathDurationLabel } from './landing-page-utils';

  interface Props {
    variant: OrgLandingPageTheme;
    series: LearningPathSeriesCourse[];
    /** When true, each course after the first says which course unlocks it. */
    sequentialUnlock?: boolean;
    labels?: LearningPathLandingPageLabels;
  }

  let { variant, series, sequentialUnlock = false, labels }: Props = $props();

  const t = $derived(courseLandingTokens(variant));

  let expandedCourses = $state<Record<string, boolean>>({});
  let activeIndex = $state(0);
  let previousIndex = $state(0);

  function toggleCourse(courseId: string) {
    expandedCourses[courseId] = !expandedCourses[courseId];
  }

  function activate(index: number) {
    if (index === activeIndex) return;

    previousIndex = activeIndex;
    activeIndex = index;
  }

  function handleFocusOut(event: FocusEvent) {
    const list = event.currentTarget as HTMLElement;
    if (list.contains(event.relatedTarget as Node | null)) return;

    activate(0);
  }

  function lessonCount(course: LearningPathSeriesCourse) {
    return course.lessonCount ?? course.lessonOutlines.length;
  }
</script>

{#if series.length > 0}
  <section id="series" class={t.sectionShell}>
    <div class="ui:max-w-[800px] ui:mx-auto">
      <div class={t.sectionHeader}>
        <span class={t.eyebrow}>{labels?.seriesEyebrow ?? 'Series · take in order'}</span>
        <h2 class={t.heading}>
          {labels?.seriesHeading ??
            labels?.seriesHeadingCount?.(series.length) ??
            `${series.length} courses in this path`}
        </h2>
        <p class={t.body}>
          {labels?.seriesLead ?? 'Each course unlocks the next once you finish its lessons and exercises.'}
        </p>
        <span class={t.headingRule} aria-hidden="true"></span>
      </div>

      <ol
        class="ui:mt-8 ui:flex ui:flex-col"
        onpointerleave={() => activate(0)}
        onfocusout={handleFocusOut}
        style="--series-rail-step: {SERIES_RAIL_STEP_MS}ms;"
      >
        {#each series as course, index (course.id)}
          {@const isLit = index <= activeIndex}
          {@const isLast = index === series.length - 1}
          <li
            class="ui:relative ui:flex ui:gap-3 ui:sm:gap-5 {isLast ? '' : 'ui:pb-4 ui:sm:pb-5'}"
            onpointerenter={() => activate(index)}
            onfocusin={() => activate(index)}
          >
            {#if !isLast}
              <span
                class="ui:absolute ui:left-[calc(1.125rem-1px)] ui:sm:left-[calc(1.25rem-1px)] ui:top-[3.5rem] ui:sm:top-[3.75rem] ui:-bottom-5 ui:w-0.5 ui:overflow-hidden ui:bg-[var(--landing-border)]"
                aria-hidden="true"
              >
                <span
                  class="ui:absolute ui:inset-0 ui:origin-top ui:bg-[var(--landing-accent)] ui:transition-transform ui:duration-[var(--series-rail-step)] ui:ease-linear ui:motion-reduce:transition-none {index <
                  activeIndex
                    ? 'ui:scale-y-100'
                    : 'ui:scale-y-0'}"
                  style="transition-delay: {seriesRailSegmentDelay(index, previousIndex, activeIndex)}ms;"
                ></span>
              </span>
            {/if}
            <div class="ui:pt-5" aria-hidden="true">
              <span
                class="ui:relative ui:z-[1] ui:flex ui:size-9 ui:sm:size-10 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-full ui:border-2 ui:text-sm ui:font-semibold ui:tabular-nums ui:transition-colors ui:duration-[var(--series-rail-step)] ui:motion-reduce:transition-none {isLit
                  ? 'ui:border-[var(--landing-accent)] ui:bg-[var(--landing-accent)] ui:text-[var(--landing-accent-fg)]'
                  : 'ui:border-[var(--landing-accent)]/60 ui:bg-[var(--landing-card)] ui:text-[var(--landing-accent)]'}"
                style="transition-delay: {seriesRailNodeDelay(index, previousIndex, activeIndex)}ms;"
              >
                {index + 1}
              </span>
            </div>

            <article
              class="ui:min-w-0 ui:flex-1 ui:bg-[var(--landing-card)] ui:border ui:transition-colors ui:duration-200 ui:[border-radius:var(--landing-radius-card)] ui:[box-shadow:var(--landing-shadow-card)] ui:p-4 ui:sm:p-5 {index ===
              activeIndex
                ? 'ui:border-[var(--landing-accent)]/50'
                : 'ui:border-[var(--landing-border)]'}"
            >
              <div
                class="ui:flex ui:flex-col ui:sm:flex-row ui:items-start ui:gap-4 ui:sm:gap-5 {course.outcomes
                  ?.length || course.lessonOutlines?.length
                  ? 'ui:mb-5'
                  : ''}"
              >
                <div
                  class="ui:aspect-video ui:w-full ui:sm:w-44 ui:shrink-0 ui:overflow-hidden ui:bg-[var(--landing-accent)]/10 ui:[border-radius:var(--landing-radius-card)]"
                >
                  <img
                    src={course.logo || DEFAULT_COURSE_BANNER_IMAGE}
                    alt={course.title}
                    loading="lazy"
                    class="ui:h-full ui:w-full ui:object-cover"
                  />
                </div>
                <div class="ui:flex-1 ui:min-w-0">
                  <span
                    class="ui:block ui:text-[11px] ui:font-semibold ui:uppercase ui:tracking-[0.12em] ui:text-[var(--landing-accent)] ui:[font-family:var(--landing-mono-family)]"
                  >
                    {labels?.seriesCourseOfLabel?.(index + 1, series.length) ??
                      `Course ${index + 1} of ${series.length}`}
                    · {labels?.seriesLessonsCount?.(lessonCount(course)) ??
                      `${lessonCount(course)} lessons`}{#if course.durationMinutes}
                      · {(labels?.durationLabel ?? defaultLearningPathDurationLabel)(course.durationMinutes)}{/if}
                  </span>
                  <h3
                    class="ui:mt-1.5 ui:text-lg ui:sm:text-xl ui:text-[var(--landing-fg)] ui:[font-weight:var(--landing-heading-weight)] ui:leading-tight"
                  >
                    {course.title}
                  </h3>
                  {#if course.authors && course.authors.length > 0}
                    <div class="ui:mt-2 ui:flex ui:items-center ui:gap-2 ui:text-xs ui:text-[var(--landing-fg-muted)]">
                      <div class="ui:flex ui:-space-x-1.5">
                        {#each course.authors.slice(0, 3) as author, authorIndex (authorIndex)}
                          {#if author.avatarUrl}
                            <img
                              src={author.avatarUrl}
                              alt=""
                              class="ui:size-5 ui:rounded-full ui:object-cover ui:ring-2 ui:ring-[var(--landing-card)]"
                            />
                          {:else}
                            <span
                              class="ui:inline-flex ui:size-5 ui:items-center ui:justify-center ui:rounded-full ui:bg-[var(--landing-accent)]/15 ui:text-[10px] ui:font-semibold ui:text-[var(--landing-accent)] ui:ring-2 ui:ring-[var(--landing-card)]"
                            >
                              {author.name.charAt(0).toUpperCase()}
                            </span>
                          {/if}
                        {/each}
                      </div>
                      <span>
                        {(labels?.seriesAuthorsLabel ?? ((names: string) => `By ${names}`))(
                          course.authors.map((author) => author.name).join(', ')
                        )}
                      </span>
                    </div>
                  {/if}
                  {#if course.description}
                    <p class="ui:mt-2 ui:line-clamp-2 ui:text-sm ui:leading-relaxed ui:text-[var(--landing-fg-muted)]">
                      {course.description}
                    </p>
                  {/if}
                  {#if index === 0}
                    <span
                      class="ui:mt-3 ui:inline-flex ui:items-center ui:px-2.5 ui:py-0.5 ui:text-xs ui:font-semibold ui:bg-[var(--landing-accent)] ui:text-[var(--landing-accent-fg)] ui:[border-radius:var(--landing-radius-pill)]"
                    >
                      {labels?.seriesStartHereLabel ?? 'Start here'}
                    </span>
                  {:else if sequentialUnlock}
                    <span
                      class="ui:mt-3 ui:flex ui:items-center ui:gap-1.5 ui:text-xs ui:text-[var(--landing-fg-muted)]"
                    >
                      <LockIcon class="ui:size-3.5" />
                      {labels?.seriesUnlocksAfterLabel?.(index) ?? `Unlocks after Course ${index}`}
                    </span>
                  {/if}
                </div>
              </div>

              <!-- What you'll learn outcomes (if present) -->
              {#if course.outcomes && course.outcomes.length > 0}
                <div class="ui:mb-6 ui:pt-4 ui:border-t ui:border-[var(--landing-border)]/60">
                  <span
                    class="ui:text-xs ui:font-semibold ui:uppercase ui:tracking-wider ui:text-[var(--landing-fg-muted)] ui:block ui:mb-3"
                  >
                    {labels?.seriesOutcomesHeading ?? "What you'll learn"}
                  </span>
                  <ul
                    class="ui:grid ui:grid-cols-1 ui:sm:grid-cols-2 ui:gap-2 ui:text-xs ui:sm:text-sm ui:text-[var(--landing-fg)]"
                  >
                    {#each course.outcomes as outcome}
                      <li class="ui:flex ui:items-start ui:gap-2">
                        <CheckIcon class="custom ui:size-3.5 ui:text-[var(--landing-accent)] ui:shrink-0 ui:mt-0.5" />
                        <span>{outcome}</span>
                      </li>
                    {/each}
                  </ul>
                </div>
              {/if}

              <!-- Expandable Lesson Outline -->
              {#if course.lessonOutlines && course.lessonOutlines.length > 0}
                <div class="ui:pt-4 ui:border-t ui:border-[var(--landing-border)]/60">
                  <button
                    type="button"
                    onclick={() => toggleCourse(course.id)}
                    class="ui:flex ui:items-center ui:gap-2 ui:text-xs ui:sm:text-sm ui:font-semibold ui:text-[var(--landing-accent)] ui:hover:underline ui:cursor-pointer"
                  >
                    <span
                      >{expandedCourses[course.id]
                        ? (labels?.hideOutlineLabel ?? 'Hide lesson outline')
                        : (labels?.showOutlineLabel ?? 'Show lesson outline')}</span
                    >
                    {#if expandedCourses[course.id]}
                      <ChevronUpIcon class="ui:size-4" />
                    {:else}
                      <ChevronDownIcon class="ui:size-4" />
                    {/if}
                  </button>

                  {#if expandedCourses[course.id]}
                    <div
                      class="ui:mt-4 ui:flex ui:flex-col ui:divide-y ui:divide-[var(--landing-border)]/40 ui:border-t ui:border-[var(--landing-border)]/40"
                    >
                      {#each course.lessonOutlines as lesson, lessonIdx (lesson.id)}
                        <div
                          class="ui:py-2.5 ui:flex ui:items-center ui:justify-between ui:gap-3 ui:text-xs ui:sm:text-sm"
                        >
                          <div class="ui:flex ui:items-center ui:gap-3">
                            <span class="ui:text-xs ui:text-[var(--landing-fg-muted)] ui:font-mono ui:w-6">
                              {(lessonIdx + 1).toString().padStart(2, '0')}
                            </span>
                            <span class="ui:text-[var(--landing-fg)]">{lesson.title}</span>
                          </div>
                          <div class="ui:flex ui:items-center ui:gap-2">
                            {#if lesson.preview}
                              <span
                                class="ui:px-2 ui:py-0.5 ui:text-[11px] ui:font-medium ui:bg-[var(--landing-accent)]/10 ui:text-[var(--landing-accent)] ui:[border-radius:var(--landing-radius-pill)]"
                              >
                                {labels?.previewLabel ?? 'Preview'}
                              </span>
                            {:else if lesson.gated}
                              <span
                                class="ui:flex ui:items-center ui:gap-1 ui:text-[11px] ui:text-[var(--landing-fg-muted)]"
                              >
                                <LockIcon class="ui:size-3" />
                                <span>{labels?.lockedLabel ?? 'Locked'}</span>
                              </span>
                            {/if}
                          </div>
                        </div>
                      {/each}
                    </div>
                  {/if}
                </div>
              {/if}
            </article>
          </li>
        {/each}
      </ol>
    </div>
  </section>
{/if}

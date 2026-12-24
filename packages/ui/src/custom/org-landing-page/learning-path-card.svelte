<script lang="ts">
  import type { LearningPathItem, OrgLandingPageLabels } from './types';
  import LayersIcon from '@lucide/svelte/icons/layers';
  import UsersIcon from '@lucide/svelte/icons/users';
  import AwardIcon from '@lucide/svelte/icons/award';
  import ClockIcon from '@lucide/svelte/icons/clock';
  import {
    defaultEnrolledLabel,
    defaultLearningPathCourseCountLabel,
    defaultLearningPathDurationLabel
  } from './landing-page-utils';
  import { safeHref } from './safe-href';
  import LearningPathFan from '../learning-path-card/learning-path-fan.svelte';
  import { DEFAULT_LEARNING_PATH_BANNER_IMAGE } from '../learning-path-card/constants';
  import { getFanLayout } from '../learning-path-card/fan';
  import { liftOnHover } from '../learning-path-card/lift-on-hover';

  interface Props {
    path: LearningPathItem;
    disableCourseLinks?: boolean;
    labels?: OrgLandingPageLabels;
  }

  let { path, disableCourseLinks = false, labels }: Props = $props();

  const href = $derived(disableCourseLinks ? undefined : path.link);
  const safePathHref = $derived(href ? safeHref(href, '') || undefined : undefined);
  const isNavigationDisabled = $derived(!safePathHref);

  const courseCountLabel = $derived(
    (labels?.learningPathCourseCountLabel ?? defaultLearningPathCourseCountLabel)(path.courseCount ?? 0)
  );

  const fanLayout = $derived(getFanLayout(path.courseCount ?? 0, path.previewCourses ?? [], false));

  const resolvedEnrolledLabel = $derived(labels?.enrolledLabel ?? defaultEnrolledLabel);

  const durationLabel = $derived(
    path.durationMinutes
      ? (labels?.learningPathDurationLabel ?? defaultLearningPathDurationLabel)(path.durationMinutes)
      : ''
  );

  function formatCurrency(cost?: number, currency = 'USD') {
    if (!cost) return labels?.freeLabel ?? 'Free';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cost);
  }
</script>

<!--
  Shared across every landing-page theme (unlike course-card.svelte, which is
  hand-authored per theme). Styling is driven entirely by the `--landing-*`
  CSS custom properties injected by LandingThemeScope, so this one component
  automatically re-skins correctly inside any theme without per-theme forks.
-->
<div class="ui:group/stack ui:relative ui:h-full" {@attach liftOnHover()}>
  <div data-lift-layer class="ui:relative ui:isolate ui:h-full ui:data-lifted:fixed ui:data-lifted:z-app-bar-elevated">
    <LearningPathFan
      layout={fanLayout}
      moreCoursesLabel={labels?.learningPathMoreCoursesLabel ?? 'more courses'}
      addFirstCourseLabel=""
      surfaceClass=""
      surfaceStyle="background: var(--landing-card); border-color: var(--landing-border); color: var(--landing-fg);"
      accentClass=""
      accentStyle="background: var(--landing-accent); border-color: var(--landing-accent); color: var(--landing-accent-fg);"
    />
    <a
      href={safePathHref}
      class="ui:relative ui:z-[5] ui:block ui:h-full ui:no-underline ui:transition-[translate] ui:duration-500 ui:ease-[cubic-bezier(0.22,1,0.36,1)] ui:motion-reduce:transition-none {fanLayout.hasFan
        ? 'ui:group-hover/stack:translate-y-2 ui:group-focus-within/stack:translate-y-2'
        : ''} {isNavigationDisabled ? 'ui:cursor-default' : 'ui:cursor-pointer'}"
      aria-disabled={isNavigationDisabled}
      tabindex={isNavigationDisabled ? -1 : undefined}
    >
      <div
        class="ui:flex ui:h-full ui:flex-col ui:overflow-hidden ui:border ui:transition-colors"
        style="background: var(--landing-card); border-color: var(--landing-border); border-radius: var(--landing-radius-card); box-shadow: var(--landing-shadow-card);"
      >
        <div class="ui:aspect-video ui:w-full ui:overflow-hidden">
          <img
            src={path.logo || DEFAULT_LEARNING_PATH_BANNER_IMAGE}
            alt={path.logo ? (path.coverImageAlt ?? '') : ''}
            loading="lazy"
            class="ui:h-full ui:w-full ui:object-cover"
          />
        </div>

        <div class="ui:flex ui:flex-1 ui:flex-col ui:gap-4 ui:p-6">
          <span
            class="ui:inline-flex ui:w-fit ui:items-center ui:gap-1.5 ui:text-xs ui:font-semibold"
            style="color: var(--landing-accent); letter-spacing: var(--landing-eyebrow-tracking); text-transform: var(--landing-eyebrow-case);"
          >
            <LayersIcon class="ui:size-3.5" />
            {labels?.learningPathLabel ?? 'Learning Path'}
          </span>

          <h3
            class="ui:text-xl"
            style="color: var(--landing-fg); font-weight: var(--landing-heading-weight); letter-spacing: var(--landing-heading-tracking); text-transform: var(--landing-heading-case);"
          >
            {path.title}
          </h3>

          <p class="ui:line-clamp-2 ui:text-sm ui:leading-relaxed" style="color: var(--landing-fg-muted)">
            {path.description}
          </p>

          <div
            class="ui:mt-auto ui:flex ui:flex-wrap ui:items-center ui:gap-x-5 ui:gap-y-2 ui:pt-2 ui:text-sm"
            style="color: var(--landing-fg-muted)"
          >
            <span class="ui:flex ui:items-center ui:gap-1.5">
              <LayersIcon class="ui:size-4" />
              {courseCountLabel}
            </span>
            {#if durationLabel}
              <span class="ui:flex ui:items-center ui:gap-1.5">
                <ClockIcon class="ui:size-4" />
                {durationLabel}
              </span>
            {/if}
            {#if path.totalStudents}
              <span class="ui:flex ui:items-center ui:gap-1.5">
                <UsersIcon class="ui:size-4" />
                {resolvedEnrolledLabel(path.totalStudents)}
              </span>
            {/if}
            {#if path.hasCertificate}
              <span class="ui:flex ui:items-center ui:gap-1.5">
                <AwardIcon class="ui:size-4" />
                {labels?.learningPathCertificateLabel ?? 'Certificate'}
              </span>
            {/if}
            <span class="ui:ml-auto ui:font-semibold" style="color: var(--landing-fg)">
              {path.price || formatCurrency(path.cost, path.currency)}
            </span>
          </div>
        </div>
      </div>
    </a>
  </div>
</div>

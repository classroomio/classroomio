<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { LearningPathHero, LearningPathLandingPageLabels, OrgLandingPageTheme } from './types';
  import LandingButton from './landing-button.svelte';
  import SafeHtmlContent from '../safe-html-content/safe-html-content.svelte';
  import { defaultLearningPathDurationLabel } from './landing-page-utils';
  import { courseLandingTokens } from './course-landing-page.tokens';
  import CheckIcon from '@lucide/svelte/icons/check';
  import StarIcon from '@lucide/svelte/icons/star';
  import GitBranchIcon from '@lucide/svelte/icons/git-branch';

  interface Props {
    variant: OrgLandingPageTheme;
    orgName?: string;
    hero: LearningPathHero;
    labels?: LearningPathLandingPageLabels;
    navigation?: Snippet;
  }

  let { variant, hero, labels, navigation }: Props = $props();

  const t = $derived(courseLandingTokens(variant));

  const durationLabel = $derived(
    hero.durationMinutes ? (labels?.durationLabel ?? defaultLearningPathDurationLabel)(hero.durationMinutes) : ''
  );

  const NAV_FRAMES: Partial<Record<OrgLandingPageTheme, { outer: string; inner: string }>> = {
    minimal: { outer: 'ui:relative ui:px-4 ui:pt-4', inner: 'ui:relative ui:max-w-[1200px] ui:mx-auto' },
    saas: {
      outer: 'ui:sticky ui:top-0 ui:z-50 ui:px-6 ui:pt-4',
      inner: 'ui:relative ui:max-w-[1180px] ui:mx-auto'
    },
    tech: {
      outer: 'ui:relative ui:bg-[var(--landing-accent)] ui:text-[var(--landing-accent-fg)] ui:px-6 ui:pt-2 ui:pb-2',
      inner: 'ui:relative ui:max-w-[1280px] ui:mx-auto'
    }
  };
  const navFrame = $derived(NAV_FRAMES[variant]);

  const isFree = $derived(hero.cost === 0);
  const costDisplay = $derived(
    isFree
      ? (labels?.enrollFreeLabel ?? 'Free')
      : hero.currency === 'USD' || !hero.currency
        ? `$${hero.cost}`
        : `${hero.currency} ${hero.cost}`
  );

  const originalCostDisplay = $derived(
    hero.originalCost
      ? hero.currency === 'USD' || !hero.currency
        ? `$${hero.originalCost}`
        : `${hero.currency} ${hero.originalCost}`
      : null
  );

  const savingsAmount = $derived(
    hero.originalCost && hero.cost && hero.originalCost > hero.cost ? hero.originalCost - hero.cost : null
  );

  const savingsPercent = $derived(
    hero.originalCost && savingsAmount ? Math.round((savingsAmount / hero.originalCost) * 100) : null
  );

  const instructorsText = $derived.by(() => {
    if (!hero.instructors || hero.instructors.length === 0) return null;
    const names = hero.instructors.map((i) => i.name);
    if (names.length === 1) return names[0];
    if (names.length === 2) {
      return labels?.taughtByTwoLabel?.(names[0], names[1]) ?? `Taught by ${names.join(' and ')}`;
    }
    const shownNames = names.slice(0, 2).join(', ');
    const remainingCount = names.length - 2;
    return (
      labels?.taughtByManyLabel?.(shownNames, remainingCount) ?? `Taught by ${shownNames} + ${remainingCount} more`
    );
  });

  const defaultFeatures = $derived([
    labels?.featuresCoursesLine?.(hero.courseCount ?? 5) ?? `All ${hero.courseCount ?? 5} courses, unlocked in order`,
    labels?.featuresContentLine?.(hero.totalLessons ?? 52, hero.totalExercises ?? 13) ??
      `${hero.totalLessons ?? 52} lessons · ${hero.totalExercises ?? 13} exercises`,
    hero.hasCertificate
      ? (labels?.featuresCertificateLine ?? 'Path certificate on completion')
      : (labels?.featuresMilestoneLine ?? 'Verified path milestone completion'),
    labels?.featuresAccessLine ?? 'Lifetime access, learn at your pace'
  ]);

  const savingsDisplay = $derived(
    savingsAmount == null
      ? null
      : hero.currency === 'USD' || !hero.currency
        ? `$${savingsAmount}`
        : `${hero.currency} ${savingsAmount}`
  );

  const features = $derived(hero.features && hero.features.length > 0 ? hero.features : defaultFeatures);
</script>

<div>
  {#if navigation}
    {#if navFrame}
      <div class={navFrame.outer}>
        <div class={navFrame.inner}>
          {@render navigation()}
        </div>
      </div>
    {:else}
      {@render navigation()}
    {/if}
  {/if}

  <header class="ui:relative ui:bg-[var(--landing-bg)] ui:border-b ui:border-[var(--landing-border)]">
    <div class="ui:max-w-[1200px] ui:mx-auto ui:px-4 ui:sm:px-6 ui:py-12 ui:lg:py-16">
      <div class="ui:grid ui:grid-cols-1 ui:lg:grid-cols-12 ui:gap-8 ui:lg:gap-12 ui:items-start">
        <!-- Left Column: Headline, Instructors, CTA, Stats -->
        <div class="ui:lg:col-span-7 ui:flex ui:flex-col ui:gap-6">
          <!-- Chip/Badge -->
          <div>
            <span
              class="ui:inline-flex ui:items-center ui:gap-1.5 ui:text-xs ui:font-semibold ui:[letter-spacing:0.06em] ui:uppercase ui:text-[var(--landing-accent)] ui:bg-[var(--landing-panel-bg-accent)] ui:px-2.5 ui:py-1"
            >
              <GitBranchIcon class="custom ui:size-3.5 ui:text-[var(--landing-accent)]" />
              <span>{hero.chip ?? 'Learning Path · Certificate'}</span>
            </span>
          </div>

          <!-- Heading & Subheading -->
          <div>
            <h1 class="{t.heroHeading} ui:text-[var(--landing-fg)] ui:mb-4">
              {hero.heading}
            </h1>
            <div
              class="{t.heroSubheading} ui:text-[var(--landing-fg-muted)] ui:max-w-2xl ui:[&_p+p]:mt-3 ui:[&_ul]:list-disc ui:[&_ul]:pl-5 ui:[&_ol]:list-decimal ui:[&_ol]:pl-5 ui:[&_a]:underline"
            >
              <SafeHtmlContent content={hero.subheading} />
            </div>
          </div>

          <!-- Instructors Stack -->
          {#if hero.instructors && hero.instructors.length > 0}
            <div class="ui:flex ui:items-center ui:gap-3 ui:text-sm ui:text-[var(--landing-fg-muted)]">
              <div class="ui:flex ui:-space-x-2 ui:overflow-hidden">
                {#each hero.instructors.slice(0, 3) as instructor (instructor.id)}
                  {#if instructor.avatarUrl}
                    <img
                      src={instructor.avatarUrl}
                      alt={instructor.name}
                      class="ui:inline-block ui:size-8 ui:rounded-full ui:ring-2 ui:ring-[var(--landing-bg)] ui:object-cover"
                    />
                  {:else}
                    <span
                      class="ui:inline-flex ui:items-center ui:justify-center ui:size-8 ui:rounded-full ui:bg-[var(--landing-accent)]/15 ui:text-[var(--landing-accent)] ui:text-xs ui:font-semibold ui:ring-2 ui:ring-[var(--landing-bg)]"
                    >
                      {instructor.name
                        .split(' ')
                        .map((p) => p[0])
                        .join('')
                        .slice(0, 2)}
                    </span>
                  {/if}
                {/each}
              </div>
              <span>{instructorsText}</span>
            </div>
          {/if}

          <!-- CTA Row -->
          <div class="ui:flex ui:flex-wrap ui:items-center ui:gap-4 ui:pt-2">
            <LandingButton
              variant="primary"
              size="lg"
              href={hero.primaryAction?.href ?? '#pricing'}
              onclick={hero.primaryAction?.onclick}
              disabled={hero.primaryAction?.disabled}
            >
              {hero.primaryAction?.label ?? labels?.enrollWithCostLabel?.(costDisplay) ?? `Enroll · ${costDisplay}`}
            </LandingButton>
            {#if savingsAmount && savingsDisplay}
              <span
                class="ui:inline-flex ui:items-center ui:px-3 ui:py-2 ui:text-xs ui:font-semibold ui:bg-[var(--landing-accent)]/10 ui:text-[var(--landing-accent)]"
              >
                {labels?.saveVsIndividualLabel?.(savingsDisplay) ?? `Save $${savingsAmount} vs individual courses`}
              </span>
            {/if}
          </div>

          <div
            class="ui:flex ui:flex-wrap ui:gap-x-10 ui:gap-y-6 ui:pt-8 ui:mt-4 ui:border-t ui:border-[var(--landing-border)]"
          >
            <div class="ui:flex ui:flex-col">
              <span class={t.socialProofValue}>
                {hero.courseCount ?? 5}
              </span>
              <span class="{t.socialProofLabel} ui:mt-0.5">
                {labels?.statCoursesLabel ?? 'courses in series'}
              </span>
            </div>

            {#if durationLabel}
              <div class="ui:flex ui:flex-col">
                <span class={t.socialProofValue}>
                  {durationLabel}
                </span>
                <span class="{t.socialProofLabel} ui:mt-0.5">
                  {labels?.statDurationLabel ?? 'to complete'}
                </span>
              </div>
            {/if}

            <div class="ui:flex ui:flex-col">
              <span class={t.socialProofValue}>
                {hero.totalStudents ?? 942}
              </span>
              <span class="{t.socialProofLabel} ui:mt-0.5">
                {labels?.statEnrolledLabel ?? 'enrolled'}
              </span>
            </div>

            {#if hero.hasCertificate}
              <div class="ui:flex ui:flex-col">
                <span class={t.socialProofValue}>
                  {labels?.statCertificateLabel ?? 'Certificate'}
                </span>
                <span class="{t.socialProofLabel} ui:mt-0.5">
                  {labels?.statOnCompletionLabel ?? 'on completion'}
                </span>
              </div>
            {/if}

            {#if (hero.reviewsCount ?? 0) > 0}
              <div class="ui:flex ui:flex-col">
                <span class="{t.socialProofValue} ui:flex ui:items-center ui:gap-1">
                  <StarIcon class="custom ui:size-5 ui:fill-amber-400 ui:text-amber-400" />
                  <span>{hero.rating ?? 4.7}</span>
                </span>
                <span class="{t.socialProofLabel} ui:mt-0.5">
                  {labels?.statReviewsLabel?.(hero.reviewsCount ?? 213) ?? `${hero.reviewsCount ?? 213} reviews`}
                </span>
              </div>
            {/if}
          </div>
        </div>

        <!-- Right Column: Sticky Enroll Box -->
        <aside class="ui:lg:col-span-5 ui:w-full">
          <div
            class="ui:sticky ui:top-20 ui:p-6 ui:sm:p-8 ui:bg-[var(--landing-card)] ui:border ui:border-[var(--landing-border)] ui:[border-radius:var(--landing-radius-card)] ui:[box-shadow:var(--landing-shadow-card)] ui:flex ui:flex-col ui:gap-6"
          >
            <div>
              <span class={t.pricingEyebrow}>
                {labels?.fullPathLabel ?? 'Full path'}
              </span>
              <div class="ui:flex ui:items-baseline ui:gap-3 ui:mt-2">
                <span class={t.pricingAmount}>
                  {costDisplay}
                </span>
                {#if originalCostDisplay && savingsPercent}
                  <span class="ui:text-sm ui:text-[var(--landing-fg-muted)] ui:line-through">
                    {originalCostDisplay}
                  </span>
                  <span
                    class="ui:text-xs ui:font-semibold ui:px-2 ui:py-0.5 ui:bg-[var(--landing-accent)]/10 ui:text-[var(--landing-accent)]"
                  >
                    {labels?.savePercentLabel?.(savingsPercent) ?? `Save ${savingsPercent}%`}
                  </span>
                {/if}
              </div>
            </div>

            <ul class="ui:flex ui:flex-col ui:gap-3 ui:text-sm ui:text-[var(--landing-fg)]">
              {#each features as feature}
                <li class="ui:flex ui:items-start ui:gap-2.5">
                  <CheckIcon class="custom ui:size-4 ui:shrink-0 ui:text-[var(--landing-accent)] ui:mt-0.5" />
                  <span>{feature}</span>
                </li>
              {/each}
            </ul>

            <div class="ui:flex ui:flex-col ui:gap-2">
              <LandingButton
                variant="primary"
                size="lg"
                class="ui:w-full"
                href={hero.primaryAction?.href ?? '#pricing'}
                onclick={hero.primaryAction?.onclick}
                disabled={hero.primaryAction?.disabled}
              >
                {labels?.enrollPathLabel ?? 'Enroll in this path'}
              </LandingButton>
              <p class="ui:text-xs ui:text-[var(--landing-fg-muted)] ui:text-center">
                {#if (hero.reviewsCount ?? 0) > 0}
                  {labels?.socialProofLabel?.(
                    hero.totalStudents ?? 942,
                    hero.rating ?? 4.7,
                    hero.reviewsCount ?? 213
                  ) ??
                    `${hero.totalStudents ?? 942} already enrolled · ${hero.rating ?? 4.7} ★ from ${hero.reviewsCount ?? 213} reviews`}
                {:else}
                  {hero.totalStudents ?? 0} {labels?.statEnrolledLabel ?? 'enrolled'}
                {/if}
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  </header>
</div>

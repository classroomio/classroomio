<script lang="ts">
  import type { OrgLandingPageProps } from '../types';
  import OrgLandingPageEmbed from '../embed.svelte';
  import OrgLandingPageLinks from '../links.svelte';
  import OrgLandingPageCallout from '../callout.svelte';
  import OrgLandingPageFooter from '../landing-page-footer.svelte';
  import CorporateNav from './nav.svelte';
  import CorporateHero from './hero.svelte';
  import CorporateCourseCard from './course-card.svelte';
  import OrgLandingPageCoursesEmpty from '../courses-empty.svelte';
  import LearningPathCard from '../learning-path-card.svelte';
  import EditableLandingSection from '../editable-section.svelte';
  import { Button } from '../../../base/button';
  import LandingThemeScope from '../landing-theme-scope.svelte';
  import LandingCardGrid from '../landing-card-grid.svelte';

  let {
    orgName,
    logoUrl,
    navItems,
    authAction,
    learnerAccount,
    hero,
    courses,
    hasMoreCourses = false,
    coursesLoaded = true,
    disableCourseLinks = false,
    learningPaths,
    hasMoreLearningPaths = false,
    embed,
    callout,
    links,
    footer,
    labels
  }: OrgLandingPageProps = $props();
</script>

<LandingThemeScope theme="corporate" class="ui:font-sans">
  <main>
    <CorporateHero {orgName} {hero}>
      {#snippet navigation()}
        <CorporateNav {orgName} {logoUrl} {navItems} {authAction} {learnerAccount} />
      {/snippet}
    </CorporateHero>

    {#if learningPaths && learningPaths.length > 0}
      <EditableLandingSection sectionKey="learningPaths">
        <section class="ui:py-24 ui:px-6 ui:border-t ui:border-[var(--landing-border)]">
          <div class="ui:max-w-[1320px] ui:mx-auto">
            <div class="ui:flex ui:items-end ui:justify-between ui:flex-wrap ui:gap-4 ui:mb-10">
              <div>
                <h2 class="ui:text-3xl ui:lg:text-4xl ui:font-semibold ui:tracking-tight ui:m-0 ui:max-w-xl">
                  {labels?.learningPathsHeading ?? 'Learning Paths'}
                </h2>
              </div>
              {#if hasMoreLearningPaths}
                <Button
                  href={disableCourseLinks ? undefined : '/learning-paths'}
                  variant="outline"
                  class="ui:rounded-none ui:font-medium"
                  disabled={disableCourseLinks}
                >
                  {labels?.browseLearningPathsLabel ?? 'Browse catalog →'}
                </Button>
              {/if}
            </div>

            <LandingCardGrid count={learningPaths.length}>
              {#each learningPaths as path (path.id)}
                <LearningPathCard {path} {disableCourseLinks} {labels} />
              {/each}
            </LandingCardGrid>
          </div>
        </section>
      </EditableLandingSection>
    {/if}

    <EditableLandingSection sectionKey="courses">
      <section class="ui:py-24 ui:px-6 ui:border-t ui:border-[var(--landing-border)]">
        <div class="ui:max-w-[1320px] ui:mx-auto">
          <div class="ui:flex ui:items-end ui:justify-between ui:flex-wrap ui:gap-4 ui:mb-10">
            <div>
              <p
                class="ui:text-xs ui:font-semibold ui:tracking-widest ui:uppercase ui:text-[var(--landing-fg)] ui:mb-3"
              >
                {labels?.catalogEyebrow ?? 'Catalog'}
              </p>
              <h2 class="ui:text-3xl ui:lg:text-4xl ui:font-semibold ui:tracking-tight ui:m-0 ui:max-w-xl">
                {labels?.catalogHeading ?? 'Courses your teams are taking'}
              </h2>
            </div>
            {#if hasMoreCourses && courses.length > 0}
              <Button
                href={disableCourseLinks ? undefined : '/courses'}
                variant="outline"
                class="ui:rounded-none ui:font-medium"
                disabled={disableCourseLinks}
              >
                {labels?.browseCoursesLabel ?? 'Browse catalog →'}
              </Button>
            {/if}
          </div>

          {#if coursesLoaded && courses.length === 0}
            <OrgLandingPageCoursesEmpty {labels} />
          {:else}
            <LandingCardGrid count={courses.length}>
              {#each courses as course, index (course.id)}
                <CorporateCourseCard {course} {disableCourseLinks} {labels} />
              {/each}
            </LandingCardGrid>
          {/if}
        </div>
      </section>
    </EditableLandingSection>
  </main>

  <OrgLandingPageLinks {links} {labels} variant="corporate" />

  <OrgLandingPageEmbed {embed} {labels} variant="corporate" />

  <OrgLandingPageCallout {callout} {labels} variant="corporate" />

  <OrgLandingPageFooter {orgName} {logoUrl} {footer} variant="corporate" />
</LandingThemeScope>

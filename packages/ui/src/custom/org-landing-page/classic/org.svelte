<script lang="ts">
  import type { OrgLandingPageProps } from '../types';
  import OrgLandingPageEmbed from '../embed.svelte';
  import OrgLandingPageLinks from '../links.svelte';
  import OrgLandingPageCallout from '../callout.svelte';
  import OrgLandingPageFooter from '../landing-page-footer.svelte';
  import ClassicNav from './nav.svelte';
  import ClassicHero from './hero.svelte';
  import ClassicCourseCard from './course-card.svelte';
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

<LandingThemeScope theme="classic" class="ui:bg-[var(--landing-bg-section)] ui:font-sans">
  <ClassicNav {orgName} {logoUrl} {navItems} {authAction} {learnerAccount} />

  <main>
    <ClassicHero {hero} />

    {#if learningPaths && learningPaths.length > 0}
      <EditableLandingSection sectionKey="learningPaths">
        <section class="ui:py-10 ui:px-6 ui:lg:px-8 ui:max-w-7xl ui:mx-auto">
          <div class="ui:text-center ui:mb-8">
            <h2 class="ui:text-3xl ui:font-bold ui:text-[var(--landing-fg)]">
              {labels?.learningPathsHeading ?? 'Learning Paths'}
            </h2>
            <div class="ui:mt-6 ui:h-px ui:w-24 ui:bg-[var(--landing-border)] ui:mx-auto"></div>
          </div>

          <LandingCardGrid count={learningPaths.length} gapClass="ui:gap-8">
            {#each learningPaths as path (path.id)}
              <LearningPathCard {path} {disableCourseLinks} {labels} />
            {/each}
          </LandingCardGrid>

          {#if hasMoreLearningPaths}
            <div class="ui:mt-12 ui:flex ui:justify-center">
              <Button
                href={disableCourseLinks ? undefined : '/learning-paths'}
                variant="outline"
                size="lg"
                class="ui:px-8"
                disabled={disableCourseLinks}
              >
                {labels?.browseLearningPathsLabel ?? 'View more learning paths'}
              </Button>
            </div>
          {/if}
        </section>
      </EditableLandingSection>
    {/if}

    <EditableLandingSection sectionKey="courses">
      <section class="ui:py-10 ui:px-6 ui:lg:px-8 ui:max-w-7xl ui:mx-auto">
        <div class="ui:text-center ui:mb-8">
          <h2 class="ui:text-3xl ui:font-bold ui:text-[var(--landing-fg)]">
            {labels?.catalogHeading ?? 'Featured Courses'}
          </h2>
          <div class="ui:mt-6 ui:h-px ui:w-24 ui:bg-[var(--landing-border)] ui:mx-auto"></div>
        </div>

        {#if coursesLoaded && courses.length === 0}
          <OrgLandingPageCoursesEmpty {labels} />
        {:else}
          <LandingCardGrid count={courses.length} gapClass="ui:gap-8">
            {#each courses as course, index (course.id)}
              <ClassicCourseCard {course} {disableCourseLinks} {labels} />
            {/each}
          </LandingCardGrid>

          {#if hasMoreCourses}
            <div class="ui:mt-12 ui:flex ui:justify-center">
              <Button
                href={disableCourseLinks ? undefined : '/courses'}
                variant="outline"
                size="lg"
                class="ui:px-8"
                disabled={disableCourseLinks}
              >
                {labels?.browseCoursesLabel ?? 'View more courses'}
              </Button>
            </div>
          {/if}
        {/if}
      </section>
    </EditableLandingSection>
  </main>

  <OrgLandingPageLinks {links} {labels} variant="classic" />

  <OrgLandingPageEmbed {embed} {labels} variant="classic" />

  <OrgLandingPageCallout {callout} {labels} variant="classic" />

  <OrgLandingPageFooter {orgName} {logoUrl} {footer} variant="classic" />
</LandingThemeScope>

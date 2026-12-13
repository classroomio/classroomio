<script lang="ts">
  import type { OrgLandingPageProps } from '../types';
  import OrgLandingPageEmbed from '../embed.svelte';
  import OrgLandingPageLinks from '../links.svelte';
  import OrgLandingPageCallout from '../callout.svelte';
  import OrgLandingPageFooter from '../landing-page-footer.svelte';
  import BoldNav from './nav.svelte';
  import BoldHero from './hero.svelte';
  import BoldCourseCard from './course-card.svelte';
  import OrgLandingPageCoursesEmpty from '../courses-empty.svelte';
  import LearningPathCard from '../learning-path-card.svelte';
  import { Button } from '../../../base/button';
  import { DotPattern } from '../../animation/dot-pattern';
  import LandingThemeScope from '../landing-theme-scope.svelte';
  import LandingCardGrid from '../landing-card-grid.svelte';
  import EditableLandingSection from '../editable-section.svelte';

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

<LandingThemeScope theme="bold" class="ui:font-sans">
  <BoldNav {orgName} {logoUrl} {navItems} {authAction} {learnerAccount} />

  <main>
    <BoldHero {hero} />

    {#if learningPaths && learningPaths.length > 0}
      <EditableLandingSection sectionKey="learningPaths">
        <section class="ui:relative ui:bg-[var(--landing-card-soft)]/30 ui:px-6 ui:overflow-hidden ui:mb-12">
          <DotPattern class="ui:opacity-[0.15]" />
          <div class="ui:relative ui:max-w-7xl ui:mx-auto">
            <div class="ui:flex ui:items-end ui:justify-between ui:mb-12">
              <h2 class="ui:text-4xl ui:font-black ui:tracking-tight">
                {labels?.learningPathsHeading ?? 'Learning Paths'}
              </h2>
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
                  size="lg"
                  class="ui:rounded-xl ui:px-8"
                  disabled={disableCourseLinks}
                >
                  {labels?.browseLearningPathsLabel ?? 'View more learning paths'}
                </Button>
              </div>
            {/if}
          </div>
        </section>
      </EditableLandingSection>
    {/if}

    <EditableLandingSection sectionKey="courses">
      <section class="ui:relative ui:bg-[var(--landing-card-soft)]/30 ui:px-6 ui:overflow-hidden ui:mb-12">
        <DotPattern class="ui:opacity-[0.15]" />
        <div class="ui:relative ui:max-w-7xl ui:mx-auto">
          <div class="ui:flex ui:items-end ui:justify-between ui:mb-12">
            <h2 class="ui:text-4xl ui:font-black ui:tracking-tight">{labels?.catalogHeading ?? 'Latest Courses'}</h2>
          </div>
          {#if coursesLoaded && courses.length === 0}
            <OrgLandingPageCoursesEmpty {labels} />
          {:else}
            <LandingCardGrid count={courses.length} gapClass="ui:gap-8" maxColumns={2}>
              {#each courses as course, index (course.id)}
                <BoldCourseCard {course} {disableCourseLinks} {labels} />
              {/each}
            </LandingCardGrid>

            {#if hasMoreCourses}
              <div class="ui:mt-12 ui:flex ui:justify-center">
                <Button
                  href={disableCourseLinks ? undefined : '/courses'}
                  size="lg"
                  class="ui:rounded-xl ui:px-8"
                  disabled={disableCourseLinks}
                >
                  {labels?.browseCoursesLabel ?? 'View more courses'}
                </Button>
              </div>
            {/if}
          {/if}
        </div>
      </section>
    </EditableLandingSection>
  </main>

  <OrgLandingPageLinks {links} {labels} variant="bold" />

  <OrgLandingPageEmbed {embed} {labels} variant="bold" />

  <OrgLandingPageCallout {callout} {labels} variant="bold" />

  <OrgLandingPageFooter {orgName} {logoUrl} {footer} variant="bold" />
</LandingThemeScope>

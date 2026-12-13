<script lang="ts">
  import type { OrgLandingPageProps } from '../types';
  import OrgLandingPageEmbed from '../embed.svelte';
  import OrgLandingPageLinks from '../links.svelte';
  import OrgLandingPageCallout from '../callout.svelte';
  import OrgLandingPageFooter from '../landing-page-footer.svelte';
  import TechNav from './nav.svelte';
  import TechHero from './hero.svelte';
  import TechCourseCard from './course-card.svelte';
  import OrgLandingPageCoursesEmpty from '../courses-empty.svelte';
  import LearningPathCard from '../learning-path-card.svelte';
  import { Button } from '../../../base/button';
  import LandingThemeScope from '../landing-theme-scope.svelte';
  import LandingCardGrid from '../landing-card-grid.svelte';
  import EditableLandingSection from '../editable-section.svelte';

  let {
    orgName,
    logoUrl,
    navItems,
    authAction,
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
    labels,
    learnerAccount
  }: OrgLandingPageProps = $props();
</script>

<LandingThemeScope theme="tech" class="ui:font-sans">
  <main>
    <TechHero {hero}>
      {#snippet navigation()}
        <TechNav {orgName} {logoUrl} {navItems} {authAction} {learnerAccount} />
      {/snippet}
    </TechHero>

    {#if learningPaths && learningPaths.length > 0}
      <EditableLandingSection sectionKey="learningPaths">
        <section class="ui:py-24 ui:px-6">
          <div class="ui:max-w-[1280px] ui:mx-auto">
            <div class="ui:flex ui:items-end ui:justify-between ui:flex-wrap ui:gap-4 ui:mb-14">
              <div>
                <h2 class="ui:text-4xl ui:lg:text-5xl ui:font-extrabold ui:tracking-tight ui:m-0">
                  {labels?.learningPathsHeading ?? 'Learning Paths'}
                </h2>
              </div>
              {#if hasMoreLearningPaths}
                <Button
                  href={disableCourseLinks ? undefined : '/learning-paths'}
                  variant="outline"
                  class="ui:rounded-none ui:font-mono ui:text-sm"
                  disabled={disableCourseLinks}
                >
                  {labels?.browseLearningPathsLabel ?? 'view all →'}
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
      <section class="ui:py-24 ui:px-6">
        <div class="ui:max-w-[1280px] ui:mx-auto">
          <div class="ui:flex ui:items-end ui:justify-between ui:flex-wrap ui:gap-4 ui:mb-14">
            <div>
              <p
                class="ui:font-mono ui:text-xs ui:tracking-widest ui:uppercase ui:text-[var(--landing-accent)] ui:mb-3"
              >
                {labels?.catalogEyebrow ?? '// catalog'}
              </p>
              <h2 class="ui:text-4xl ui:lg:text-5xl ui:font-extrabold ui:tracking-tight ui:m-0">
                {labels?.catalogHeading ?? 'Latest courses'}
              </h2>
            </div>
            {#if hasMoreCourses && courses.length > 0}
              <Button
                href={disableCourseLinks ? undefined : '/courses'}
                variant="outline"
                class="ui:rounded-none ui:font-mono ui:text-sm"
                disabled={disableCourseLinks}
              >
                {labels?.browseCoursesLabel ?? 'view all →'}
              </Button>
            {/if}
          </div>

          {#if coursesLoaded && courses.length === 0}
            <OrgLandingPageCoursesEmpty {labels} />
          {:else}
            <LandingCardGrid count={courses.length}>
              {#each courses as course, index (course.id)}
                <TechCourseCard {course} {disableCourseLinks} {labels} />
              {/each}
            </LandingCardGrid>
          {/if}
        </div>
      </section>
    </EditableLandingSection>
  </main>

  <OrgLandingPageLinks {links} {labels} variant="tech" />

  <OrgLandingPageEmbed {embed} {labels} variant="tech" />

  <OrgLandingPageCallout {callout} {labels} variant="tech" />

  <OrgLandingPageFooter {orgName} {logoUrl} {footer} variant="tech" />
</LandingThemeScope>

<script lang="ts">
  import type { OrgLandingPageProps } from '../types';
  import OrgLandingPageEmbed from '../embed.svelte';
  import OrgLandingPageLinks from '../links.svelte';
  import OrgLandingPageCallout from '../callout.svelte';
  import OrgLandingPageFooter from '../landing-page-footer.svelte';
  import StudioNav from './nav.svelte';
  import StudioHero from './hero.svelte';
  import StudioCourseCard from './course-card.svelte';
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

<LandingThemeScope theme="studio" class="ui:font-sans">
  <main>
    <StudioHero {hero} {courses}>
      {#snippet navigation()}
        <StudioNav {orgName} {logoUrl} {navItems} {authAction} {learnerAccount} />
      {/snippet}
    </StudioHero>

    {#if learningPaths && learningPaths.length > 0}
      <EditableLandingSection sectionKey="learningPaths">
        <section class="ui:py-24 ui:px-6 ui:border-t ui:border-[var(--landing-border)]">
          <div class="ui:max-w-[1320px] ui:mx-auto">
            <div class="ui:grid ui:grid-cols-1 ui:md:grid-cols-2 ui:gap-12 ui:items-end ui:mb-12">
              <div>
                <p
                  class="ui:text-sm ui:text-[var(--landing-fg-muted)] ui:mb-1.5 ui:inline-flex ui:items-center ui:gap-2"
                >
                  <span class="ui:size-1.5 ui:rounded-full ui:bg-[var(--landing-accent)]"></span>
                  {labels?.learningPathLabel ?? 'Learning Path'}
                </p>
                <h2 class="ui:text-3xl ui:lg:text-4xl ui:font-semibold ui:tracking-tight ui:m-0">
                  {labels?.learningPathsHeading ?? 'Learning Paths'}
                </h2>
              </div>
              {#if hasMoreLearningPaths}
                <div class="ui:flex ui:justify-start ui:md:justify-end">
                  <Button
                    href={disableCourseLinks ? undefined : '/learning-paths'}
                    variant="outline"
                    class="ui:rounded-md"
                    disabled={disableCourseLinks}
                  >
                    {labels?.browseLearningPathsLabel ?? 'Browse all →'}
                  </Button>
                </div>
              {/if}
            </div>

            <LandingCardGrid count={learningPaths.length} gapClass="ui:gap-4">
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
          <div class="ui:grid ui:grid-cols-1 ui:md:grid-cols-2 ui:gap-12 ui:items-end ui:mb-12">
            <div>
              <p class="ui:text-sm ui:text-[var(--landing-fg-muted)] ui:mb-1.5 ui:inline-flex ui:items-center ui:gap-2">
                <span class="ui:size-1.5 ui:rounded-full ui:bg-[var(--landing-accent)]"></span>
                {labels?.catalogEyebrow ?? 'Catalog'}
              </p>
              <h2 class="ui:text-3xl ui:lg:text-4xl ui:font-semibold ui:tracking-tight ui:m-0">
                {labels?.catalogHeading ?? 'Courses your team can actually finish.'}
              </h2>
            </div>
            {#if hasMoreCourses && courses.length > 0}
              <div class="ui:flex ui:justify-start ui:md:justify-end">
                <Button
                  href={disableCourseLinks ? undefined : '/courses'}
                  variant="outline"
                  class="ui:rounded-md"
                  disabled={disableCourseLinks}
                >
                  {labels?.browseCoursesLabel ?? 'Browse all →'}
                </Button>
              </div>
            {/if}
          </div>

          {#if coursesLoaded && courses.length === 0}
            <OrgLandingPageCoursesEmpty {labels} />
          {:else}
            <LandingCardGrid count={courses.length} gapClass="ui:gap-4">
              {#each courses as course, index (course.id)}
                <StudioCourseCard {course} {disableCourseLinks} {labels} />
              {/each}
            </LandingCardGrid>
          {/if}
        </div>
      </section>
    </EditableLandingSection>
  </main>

  <OrgLandingPageLinks {links} {labels} variant="studio" />

  <OrgLandingPageEmbed {embed} {labels} variant="studio" />

  <OrgLandingPageCallout {callout} {labels} variant="studio" />

  <OrgLandingPageFooter {orgName} {logoUrl} {footer} variant="studio" />
</LandingThemeScope>

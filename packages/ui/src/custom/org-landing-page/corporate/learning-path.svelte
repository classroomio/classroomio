<script lang="ts">
  import type { LearningPathLandingPageProps } from '../types';
  import CorporateNav from './nav.svelte';
  import LearningPathHero from '../learning-path-hero.svelte';
  import LearningPathAbout from '../learning-path-about.svelte';
  import LearningPathSeries from '../learning-path-series.svelte';
  import LearningPathCertificate from '../learning-path-certificate.svelte';
  import LearningPathInstructors from '../learning-path-instructors.svelte';
  import LearningPathReviews from '../learning-path-reviews.svelte';
  import LearningPathFaq from '../learning-path-faq.svelte';
  import LearningPathPricing from '../learning-path-pricing.svelte';
  import OrgLandingPageFooter from '../landing-page-footer.svelte';
  import LandingThemeScope from '../landing-theme-scope.svelte';
  import CourseSectionNav from '../course-section-nav.svelte';
  import { buildLearningPathSectionNavItems } from '../learning-path-detail.helpers';

  let {
    orgName,
    logoUrl,
    navItems,
    authAction,
    learnerAccount,
    hero,
    about,
    series,
    sequentialUnlock,
    certificate,
    hasCertificate,
    instructors,
    reviews,
    faq,
    pricing,
    footer,
    labels
  }: LearningPathLandingPageProps = $props();

  const sectionNavItems = $derived(
    buildLearningPathSectionNavItems({ about, series, hasCertificate, instructors, reviews, faq, pricing }, labels)
  );
</script>

<LandingThemeScope theme="corporate" class="ui:font-sans">
  <main>
    <LearningPathHero variant="corporate" {orgName} {hero} {labels}>
      {#snippet navigation()}
        <CorporateNav {orgName} {logoUrl} {navItems} {authAction} {learnerAccount} />
      {/snippet}
    </LearningPathHero>

    <CourseSectionNav variant="corporate" items={sectionNavItems} {labels} />
    <LearningPathAbout variant="corporate" {about} {labels} />
    <LearningPathSeries variant="corporate" {series} {sequentialUnlock} {labels} />
    <LearningPathCertificate variant="corporate" {certificate} {hasCertificate} {labels} />
    <LearningPathInstructors variant="corporate" {instructors} {labels} />
    <LearningPathReviews variant="corporate" {reviews} {labels} />
    <LearningPathFaq variant="corporate" {faq} {labels} />
    <LearningPathPricing variant="corporate" {pricing} {labels} />
  </main>

  <OrgLandingPageFooter {orgName} {logoUrl} {footer} variant="corporate" />
</LandingThemeScope>

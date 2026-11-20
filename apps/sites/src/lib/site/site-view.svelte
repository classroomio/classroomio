<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import LandingButton from '@cio/ui/custom/org-landing-page/landing-button.svelte';
  import LearnerMenu from '@cio/ui/custom/org-landing-page/learner-menu.svelte';
  import {
    SitePage,
    buildSiteCourseTemplateData,
    resolveSiteBaseTheme,
    type SiteFormStatus,
    type SiteRenderData
  } from '@cio/ui/custom/site-builder';
  import {
    buildSitePostPath,
    type TPublicSiteCourse,
    type TSiteChrome,
    type TSiteLink,
    type TSitePageDocument,
    type TSiteTheme
  } from '@cio/utils/validation/site';

  import { buildAuthPresentation } from './auth';
  import { SITE_AUTH_LABELS } from './auth-labels';
  import { SiteAuthState } from './auth-state.svelte';
  import { SiteCourseEnrollmentState } from './course-enrollment-state.svelte';
  import { listDocumentBlocks } from './document';
  import { SiteFormController } from './form-controller.svelte';
  import { trackSitePageView } from './tracking';
  import type { SiteViewOrg, SiteViewTracking } from './types';

  interface Props {
    org: SiteViewOrg;
    chrome: TSiteChrome;
    theme: TSiteTheme;
    document: TSitePageDocument;
    renderData: SiteRenderData;
    postsPath: string;
    main?: Snippet;
    pageId: string;
    pathname: string;
    embedSrc: (blockId: string) => string;
    course?: TPublicSiteCourse | null;
    tracking?: SiteViewTracking | null;
    preview?: boolean;
    initialForm?: { blockId: string; status: SiteFormStatus } | null;
  }

  let {
    org,
    chrome,
    theme,
    document,
    renderData,
    postsPath,
    main,
    pageId,
    pathname,
    embedSrc,
    course = null,
    tracking = null,
    preview = false,
    initialForm = null
  }: Props = $props();

  const auth = new SiteAuthState();
  const enrollment = new SiteCourseEnrollmentState();
  const forms = new SiteFormController({
    pageId: () => pageId,
    pathname: () => pathname,
    redirects: () => formRedirects,
    initial: () => initialForm
  });

  const presentation = $derived(
    preview
      ? buildAuthPresentation({ status: 'anonymous', session: null, organizationId: org.id })
      : buildAuthPresentation({ status: auth.status, session: auth.session, organizationId: org.id })
  );
  const baseTheme = $derived(resolveSiteBaseTheme(theme));
  const formRedirects = $derived(
    Object.fromEntries(
      listDocumentBlocks(document)
        .filter((block) => block.type === 'form')
        .flatMap((block) => {
          const redirect = (block.props as { redirect?: { kind: string; value: string } }).redirect;

          return redirect?.kind === 'url' ? [[block.id, redirect.value]] : [];
        })
    )
  );

  function resolvePostLink(link: TSiteLink): string | undefined {
    return link.kind === 'post' ? buildSitePostPath(postsPath, link.value) : undefined;
  }

  const courseTemplate = $derived(
    course
      ? buildSiteCourseTemplateData({
          course,
          orgName: org.name,
          orgAvatarUrl: org.logoUrl,
          enrollHref: '/course/' + encodeURIComponent(course.slug) + '/enroll',
          continueHref: enrollment.isEnrolled ? '/courses/' + course.id : undefined
        })
      : undefined
  );

  onMount(() => {
    if (preview) return;

    if (tracking) trackSitePageView(org.id, tracking);

    void auth.load().then(() => {
      if (course && auth.session?.user) void enrollment.load(org.id, course.slug);
    });
  });
</script>

{#snippet authSlot()}
  {#if presentation.authAction.loading}
    <span class="auth-placeholder" aria-hidden="true"></span>
  {:else if presentation.learnerAccount}
    <LearnerMenu account={presentation.learnerAccount} authAction={presentation.authAction} theme={baseTheme} />
  {:else}
    <div class="auth-links">
      <LandingButton variant="tertiary" size="sm" href="/login">{SITE_AUTH_LABELS.signIn}</LandingButton>
      <LandingButton variant="primary" size="sm" href="/signup">{SITE_AUTH_LABELS.signUp}</LandingButton>
    </div>
  {/if}
{/snippet}

<SitePage
  {document}
  {chrome}
  {theme}
  data={renderData}
  orgName={org.name}
  logoUrl={org.logoUrl}
  form={preview ? undefined : forms.binding}
  htmlEmbedSrc={embedSrc}
  resolveLink={resolvePostLink}
  {main}
  course={courseTemplate}
  {authSlot}
  authAction={presentation.authAction}
  learnerAccount={presentation.learnerAccount}
/>

<style>
  .auth-placeholder {
    display: inline-block;
    width: 9.5rem;
    height: 2rem;
  }

  .auth-links {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
</style>

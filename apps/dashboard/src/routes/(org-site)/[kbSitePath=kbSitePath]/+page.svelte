<script lang="ts">
  import { page } from '$app/state';
  import { OrgLandingPageFooter } from '@cio/ui/custom/org-landing-page';
  import { appInitApi } from '$features/app/init.svelte';
  import KbSiteStructuredData from '$features/kb/components/site/kb-site-structured-data.svelte';
  import KbSiteView from '$features/kb/components/site/kb-site-view.svelte';
  import { getKbSiteMemberAccess } from '$features/kb/utils/kb-site-utils';
  import { filterKbSitePagesBySpace, KB_SITE_SPACE_PARAM } from '$features/kb/utils/kb-help-site-entry';
  import { resolveOrgLandingAuthAction } from '$features/org/utils/org-landing-auth-action';
  import { resolveOrgLandingLearnerAccount } from '$features/org/utils/org-landing-learner-account';
  import { profile, user } from '$lib/utils/store/user';

  let { data } = $props();

  const memberAccess = $derived(getKbSiteMemberAccess(data.site));
  const spaceParam = $derived(page.url.searchParams.get(KB_SITE_SPACE_PARAM));
  const space = $derived(data.site.spaces.find((candidate) => candidate.id === spaceParam) ?? null);
  const pages = $derived(filterKbSitePagesBySpace(data.site.pages, space?.id ?? null));

  const authAction = $derived(
    resolveOrgLandingAuthAction({ org: data.org, locals: data.locals, user: $user, appInitApi })
  );
  const learnerAccount = $derived(
    resolveOrgLandingLearnerAccount({ org: data.org, locals: data.locals, user: $user, profile: $profile, appInitApi })
  );
</script>

{#snippet footer()}
  <OrgLandingPageFooter
    orgName={data.org?.name ?? ''}
    logoUrl={data.org?.avatarUrl ?? null}
    footer={data.footer}
    variant={data.theme}
  />
{/snippet}

<KbSiteStructuredData items={data.structuredData} />

<KbSiteView
  class="min-h-screen"
  orgName={data.site.org.name}
  siteName={data.site.org.siteName ?? ''}
  logoUrl={data.site.org.avatarUrl}
  settings={data.site.settings}
  landingTheme={data.landingTheme}
  {pages}
  spaceName={space?.name ?? null}
  basePath={data.basePath}
  popularPageIds={data.site.popularPageIds}
  memberSpaceIds={memberAccess.memberSpaceIds}
  lockedPageCount={memberAccess.lockedPageCount}
  {authAction}
  {learnerAccount}
  {footer}
/>

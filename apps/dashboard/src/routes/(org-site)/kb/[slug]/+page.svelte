<script lang="ts">
  import { OrgLandingPageFooter } from '@cio/ui/custom/org-landing-page';
  import { appInitApi } from '$features/app/init.svelte';
  import KbSiteArticleBody from '$features/kb/components/site/kb-site-article-body.svelte';
  import KbSiteView from '$features/kb/components/site/kb-site-view.svelte';
  import { kbPageCoverUrl, pickDefaultKbPageCover } from '$features/kb/utils/kb-page-covers';
  import { resolveOrgLandingAuthAction } from '$features/org/utils/org-landing-auth-action';
  import { resolveOrgLandingLearnerAccount } from '$features/org/utils/org-landing-learner-account';
  import { profile, user } from '$lib/utils/store/user';

  let { data } = $props();

  const kbPage = $derived(data.kbPage);
  const coverUrl = $derived(kbPage.coverImageUrl ?? kbPageCoverUrl(pickDefaultKbPageCover(kbPage.id).id));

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

{#snippet article()}
  <KbSiteArticleBody {kbPage} />
{/snippet}

<KbSiteView
  class="min-h-screen"
  orgName={data.site.org.name}
  siteName={data.site.org.siteName ?? ''}
  logoUrl={data.site.org.avatarUrl}
  settings={data.site.settings}
  landingTheme={data.landingTheme}
  pages={data.site.pages}
  currentSlug={kbPage.slug}
  {coverUrl}
  articleHasContent={kbPage.blocks.length > 0}
  {article}
  {authAction}
  {learnerAccount}
  {footer}
/>

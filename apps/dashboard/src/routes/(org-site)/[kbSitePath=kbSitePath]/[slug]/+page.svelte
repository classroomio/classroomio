<script lang="ts">
  import { OrgLandingPageFooter } from '@cio/ui/custom/org-landing-page';
  import { appInitApi } from '$features/app/init.svelte';
  import KbSiteArticleBody from '$features/kb/components/site/kb-site-article-body.svelte';
  import KbSiteStructuredData from '$features/kb/components/site/kb-site-structured-data.svelte';
  import KbSiteView from '$features/kb/components/site/kb-site-view.svelte';
  import { kbPageCoverUrl, pickDefaultKbPageCover } from '$features/kb/utils/kb-page-covers';
  import { getKbSiteMemberAccess, prepareKbSiteArticle } from '$features/kb/utils/kb-site-utils';
  import { resolveOrgLandingAuthAction } from '$features/org/utils/org-landing-auth-action';
  import { resolveOrgLandingLearnerAccount } from '$features/org/utils/org-landing-learner-account';
  import { profile, user } from '$lib/utils/store/user';

  let { data } = $props();

  const kbPage = $derived(data.kbPage);
  const article = $derived(prepareKbSiteArticle(kbPage.blocks, data.basePath));
  const memberAccess = $derived(getKbSiteMemberAccess(data.site));
  const membersOnly = $derived(Boolean(kbPage.spaceId) && memberAccess.memberSpaceIds.includes(kbPage.spaceId!));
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

{#snippet articleBody()}
  <KbSiteArticleBody
    {kbPage}
    blocks={article.blocks}
    siteName={data.site.org.siteName ?? ''}
    features={data.site.settings.features}
    {membersOnly}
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
  pages={data.site.pages}
  spaces={data.site.spaces}
  basePath={data.basePath}
  popularPageIds={data.site.popularPageIds}
  memberSpaceIds={memberAccess.memberSpaceIds}
  lockedPageCount={memberAccess.lockedPageCount}
  outline={article.outline}
  currentSlug={kbPage.slug}
  {coverUrl}
  articleHasContent={kbPage.blocks.length > 0}
  article={articleBody}
  {authAction}
  {learnerAccount}
  {footer}
/>

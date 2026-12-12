<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { TSiteChrome, TSitePageDocument, TSiteTheme } from '@cio/utils/validation/site';
  import type { CourseItem, LandingLearnerAccount, LandingNavAuthAction } from '../org-landing-page/types';
  import { headerNeedsGenericNav } from './adapters/nav-items';
  import { NAV_IN_HERO_THEMES } from './adapters/theme-components';
  import ThemeNav from './adapters/theme-nav.svelte';
  import Chrome from './chrome/chrome.svelte';
  import { resolveSiteBaseTheme } from './theme/site-theme';
  import PageRenderer from './render/page-renderer.svelte';
  import SiteProvider from './render/site-provider.svelte';
  import type { SiteCourseTemplateData, SiteFormBinding, SiteLabels, SiteLinkResolver, SiteRenderData } from './types';

  interface Props {
    document: TSitePageDocument;
    chrome: TSiteChrome;
    theme: TSiteTheme;
    data?: SiteRenderData;
    labels?: SiteLabels;
    course?: SiteCourseTemplateData;
    siteCourses?: CourseItem[];
    orgName?: string;
    logoUrl?: string;
    form?: SiteFormBinding;
    htmlEmbedSrc?: (blockId: string) => string | undefined;
    disableLinks?: boolean;
    resolveLink?: SiteLinkResolver;
    authSlot?: Snippet;
    authAction?: LandingNavAuthAction;
    learnerAccount?: LandingLearnerAccount;
    onCookieConsent?: (choice: 'accept' | 'reject' | 'customise') => void;
    main?: Snippet;
  }

  let {
    document,
    chrome,
    theme,
    data,
    labels,
    course,
    siteCourses,
    orgName,
    logoUrl,
    form,
    htmlEmbedSrc,
    disableLinks,
    resolveLink,
    authSlot,
    authAction,
    learnerAccount,
    onCookieConsent,
    main
  }: Props = $props();

  const firstBlock = $derived(document.sections[0]?.columns[0]?.blocks[0]);
  const themeHeaderInHero = $derived(
    theme.preset !== 'custom' || theme.base !== undefined
      ? NAV_IN_HERO_THEMES.includes(resolveSiteBaseTheme(theme)) && !headerNeedsGenericNav(chrome.header)
      : false
  );
  const heroHostsHeader = $derived(
    themeHeaderInHero && firstBlock?.type === 'hero' && firstBlock.variant === undefined ? firstBlock.id : undefined
  );
</script>

{#snippet heroNavigation()}
  <ThemeNav header={chrome.header} {authAction} {learnerAccount} />
{/snippet}

<SiteProvider
  {theme}
  {data}
  {labels}
  {course}
  {siteCourses}
  {orgName}
  {logoUrl}
  {form}
  {htmlEmbedSrc}
  {disableLinks}
  {resolveLink}
  heroNavigation={heroHostsHeader ? heroNavigation : undefined}
  heroNavigationBlockId={heroHostsHeader}
>
  <Chrome {chrome} part="top" {authSlot} {authAction} {learnerAccount} headerInHero={heroHostsHeader !== undefined} />
  <main id="main-content">
    {#if main}
      {@render main()}
    {:else}
      <PageRenderer {document} />
    {/if}
  </main>
  <Chrome {chrome} part="bottom" {onCookieConsent} />
</SiteProvider>

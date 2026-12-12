<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { TSiteChrome } from '@cio/utils/validation/site';
  import type { LandingLearnerAccount, LandingNavAuthAction } from '../../org-landing-page/types';
  import SiteFooter from '../adapters/site-footer.svelte';
  import { headerNeedsGenericNav } from '../adapters/nav-items';
  import ThemeNav from '../adapters/theme-nav.svelte';
  import { getSiteRenderContext } from '../context';
  import NodeFrame from '../render/node-frame.svelte';
  import AnnouncementBar from './announcement-bar.svelte';
  import CookieBanner from './cookie-banner.svelte';
  import FloatingContact from './floating-contact.svelte';
  import GenericHeader from './generic-header.svelte';

  interface Props {
    chrome: TSiteChrome;
    part: 'top' | 'bottom';
    /** Renders the signed-in state in the generic header. Apps fill it client-side so the server HTML stays anonymous. */
    authSlot?: Snippet;
    /** Auth button and learner menu for a theme's own nav, which takes them as props rather than a snippet. */
    authAction?: LandingNavAuthAction;
    learnerAccount?: LandingLearnerAccount;
    /** True when the header is rendered inside the first hero instead of here. */
    headerInHero?: boolean;
    onCookieConsent?: (choice: 'accept' | 'reject' | 'customise') => void;
  }

  let { chrome, part, authSlot, authAction, learnerAccount, headerInHero = false, onCookieConsent }: Props = $props();

  const ctx = getSiteRenderContext();

  const useThemeNav = $derived(ctx.themeVariants && !headerNeedsGenericNav(chrome.header));
</script>

{#if part === 'top'}
  <NodeFrame id="chrome:announcement" kind="chrome" type="announcement">
    <AnnouncementBar announcement={chrome.announcement} />
  </NodeFrame>

  {#if !headerInHero}
    <NodeFrame id="chrome:header" kind="chrome" type="header">
      {#if useThemeNav}
        <ThemeNav header={chrome.header} {authAction} {learnerAccount} />
      {:else}
        <GenericHeader header={chrome.header} {authSlot} />
      {/if}
    </NodeFrame>
  {/if}
{:else}
  <NodeFrame id="chrome:footer" kind="chrome" type="footer">
    <SiteFooter footer={chrome.footer} orgName={chrome.profile.name} />
  </NodeFrame>
  <CookieBanner banner={chrome.cookieBanner} onConsent={onCookieConsent} />
  <FloatingContact contact={chrome.floatingContact} />
{/if}

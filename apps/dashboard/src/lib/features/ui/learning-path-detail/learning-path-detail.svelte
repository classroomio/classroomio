<script lang="ts">
  import type { Component } from 'svelte';
  import { resolve } from '$app/paths';

  import { page } from '$app/state';
  import { currentOrg } from '$lib/utils/store/org';
  import { user, profile } from '$lib/utils/store/user';

  import { importLearningPathLandingPageTheme, normalizeLandingPageSettings } from '$features/org/utils/landing-page';
  import { appInitApi } from '$features/app/init.svelte';
  import { resolveOrgLandingAuthAction } from '$features/org/utils/org-landing-auth-action';
  import { resolveOrgLandingLearnerAccount } from '$features/org/utils/org-landing-learner-account';
  import type { AccountOrg, PublicOrg } from '$features/app/types';
  import type { KbSiteLandingLink } from '$features/kb/utils/types';
  import type { LearningPathDetail as LearningPathDetailData } from '@cio/ui/custom/org-landing-page';
  import { buildLearningPathLandingPageProps } from './utils';

  interface Props {
    detail: LearningPathDetailData;
    org?: AccountOrg | PublicOrg | null;
    /** Pre-resolved theme component from the route's load function (eliminates the flash on SSR pages). */
    themeComponent?: Component | null;
    /** The public help site the header and footer link to. */
    helpSite?: KbSiteLandingLink | null;
  }

  let { detail, org = null, themeComponent = null, helpSite = null }: Props = $props();

  const activeOrg = $derived(org ?? $currentOrg);
  const landingSettings = $derived(normalizeLandingPageSettings(activeOrg.landingpage));

  const authAction = $derived(
    resolveOrgLandingAuthAction({
      org: activeOrg,
      locals: page.data?.locals,
      user: $user,
      appInitApi
    })
  );

  const learnerAccount = $derived(
    resolveOrgLandingLearnerAccount({
      org: activeOrg,
      locals: page.data?.locals,
      user: $user,
      profile: $profile,
      appInitApi
    })
  );

  const enrollHref = $derived(detail.slug ? resolve(`/learning-paths/${detail.slug}/enroll`, {}) : '#');

  const landingProps = $derived(
    buildLearningPathLandingPageProps(detail, activeOrg, { enrollHref, authAction, learnerAccount, helpSite })
  );

  let importedThemeComponent = $state<Component | null>(null);
  const ThemeComponent = $derived(themeComponent ?? importedThemeComponent);

  $effect(() => {
    // Skip client-side loading if the theme was already resolved server-side.
    if (themeComponent) {
      return;
    }

    const theme = landingSettings.theme;
    let cancelled = false;

    void importLearningPathLandingPageTheme(theme).then((mod) => {
      if (!cancelled) {
        importedThemeComponent = mod.default;
      }
    });

    return () => {
      cancelled = true;
    };
  });
</script>

{#if ThemeComponent}
  <ThemeComponent {...landingProps} />
{/if}

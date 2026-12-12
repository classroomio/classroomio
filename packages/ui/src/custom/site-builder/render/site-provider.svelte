<script lang="ts">
  import type { Snippet } from 'svelte';
  import { createSiteRenderContext, setSiteRenderContext, type SiteRenderInput } from '../context';
  import { getSiteEditContext } from '../edit-context';
  import SiteThemeScope from '../theme/site-theme-scope.svelte';

  type Props = Omit<SiteRenderInput, 'editing'> & {
    themeScope?: boolean;
    class?: string;
    children: Snippet;
  };

  let {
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
    heroNavigation,
    heroNavigationBlockId,
    themeScope = true,
    class: className = '',
    children
  }: Props = $props();

  const edit = getSiteEditContext();

  setSiteRenderContext(
    createSiteRenderContext(() => ({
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
      heroNavigation,
      heroNavigationBlockId,
      editing: edit !== null
    }))
  );
</script>

{#if themeScope}
  <SiteThemeScope {theme} class={className}>
    {@render children()}
  </SiteThemeScope>
{:else}
  {@render children()}
{/if}

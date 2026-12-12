<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { TSiteTheme } from '@cio/utils/validation/site';
  import { cn } from '../../../tools';
  import { siteThemeFontsHref, siteThemeStyle } from './site-theme';

  let {
    theme,
    class: className = '',
    children
  }: {
    theme: TSiteTheme;
    class?: string;
    children: Snippet;
  } = $props();

  const fontsHref = $derived(siteThemeFontsHref(theme));
</script>

<svelte:head>
  {#if fontsHref}
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
    <link rel="stylesheet" href={fontsHref} />
  {/if}
</svelte:head>

<div
  data-site-theme={theme.preset}
  class={cn(
    'ui:min-h-screen ui:bg-[var(--landing-bg)] ui:text-[var(--landing-fg)] ui:[font-family:var(--landing-font-body)]',
    className
  )}
  style={siteThemeStyle(theme)}
>
  {@render children()}
</div>

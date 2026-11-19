<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { TSiteTheme } from '@cio/utils/validation/site';
  import { cn } from '../../../tools';
  import { siteThemeStyle } from './site-theme';

  let {
    theme,
    class: className = '',
    children
  }: {
    theme: TSiteTheme;
    class?: string;
    children: Snippet;
  } = $props();
</script>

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

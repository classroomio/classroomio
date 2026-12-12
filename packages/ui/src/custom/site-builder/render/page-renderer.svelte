<script lang="ts">
  import type { TSitePageDocument } from '@cio/utils/validation/site';
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import Section from './section.svelte';

  let { document, class: className = '' }: { document: TSitePageDocument; class?: string } = $props();

  const ctx = getSiteRenderContext();

  const frameClass = $derived(
    ctx.theme === 'quartz' && ctx.themeVariants
      ? 'ui:mx-auto ui:max-w-[1200px] ui:border-x ui:border-[var(--landing-border)]'
      : ''
  );
</script>

<div data-site-page class={cn('ui:@container ui:w-full', frameClass, className)}>
  {#each document.sections ?? [] as section (section.id)}
    <Section {section} />
  {/each}
</div>

<style>
  @media (prefers-reduced-motion: no-preference) {
    :global(.sb-anim-pre) {
      opacity: 0;
      transform: translateY(24px);
    }
    :global(.sb-anim-pre[data-sb-anim='fade']) {
      transform: none;
    }
    :global(.sb-anim-pre.sb-anim-in) {
      opacity: 1;
      transform: none;
      transition:
        opacity 0.7s ease,
        transform 0.7s ease;
    }
  }
</style>

<script lang="ts">
  import { cn } from '../../../tools';

  let { src, name = '', class: className = 'ui:size-10' }: { src?: string; name?: string; class?: string } = $props();

  const initials = $derived(
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('')
  );
</script>

{#if src}
  <img {src} alt="" loading="lazy" class={cn('ui:shrink-0 ui:rounded-full ui:object-cover', className)} />
{:else}
  <span
    aria-hidden="true"
    class={cn(
      'ui:inline-flex ui:shrink-0 ui:items-center ui:justify-center ui:rounded-full ui:bg-[var(--landing-panel-bg-accent)] ui:text-sm ui:font-semibold ui:text-[var(--landing-accent)]',
      className
    )}
  >
    {initials}
  </span>
{/if}

<script lang="ts">
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import type { KbSiteNode } from '../../utils/kb-site-utils';

  type Props = {
    roots: KbSiteNode[];
    activePath: KbSiteNode[];
    basePath: string;
  };

  let { roots, activePath, basePath }: Props = $props();

  const activeIds = $derived(new Set(activePath.map((node) => node.id)));
  const activeId = $derived(activePath[activePath.length - 1]?.id ?? null);
</script>

{#snippet branch(nodes: KbSiteNode[], depth: number)}
  <ul class="flex flex-col gap-0.5">
    {#each nodes as node (node.id)}
      {@const open = activeIds.has(node.id) && node.children.length > 0}
      <li>
        <a
          href={`${basePath}/${node.slug}`}
          data-kb-link={node.slug}
          class="flex items-center gap-1 rounded-md py-1 pr-2 text-[13px] hover:bg-[var(--landing-card-soft)]"
          class:font-medium={node.id === activeId}
          class:text-[var(--landing-accent)]={node.id === activeId}
          style:padding-left={`${0.25 + depth * 0.75}rem`}
          aria-current={node.id === activeId ? 'page' : undefined}
        >
          <span class="flex size-4 shrink-0 items-center justify-center text-[var(--landing-fg-muted)]">
            {#if node.children.length > 0}
              <ChevronRightIcon class="custom size-3.5 transition-transform {open ? 'rotate-90' : ''}" />
            {/if}
          </span>
          <span class="truncate">{node.title}</span>
        </a>
        {#if open}
          {@render branch(node.children, depth + 1)}
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<div class="flex flex-col gap-4">
  {#each roots as root (root.id)}
    <div>
      <a
        href={`${basePath}/${root.slug}`}
        data-kb-link={root.slug}
        class="mb-1 block px-1 text-xs font-semibold tracking-wide text-[var(--landing-fg-muted)] uppercase hover:text-[var(--landing-fg)]"
        class:text-[var(--landing-accent)]={root.id === activeId}
      >
        {root.title}
      </a>
      {@render branch(root.children, 0)}
    </div>
  {/each}
</div>

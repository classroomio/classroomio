<script lang="ts">
  import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
  import type { TKbSiteBreadcrumbStyle } from '@cio/utils/validation/kb';
  import { t } from '$lib/utils/functions/translations';
  import { resolveKbSiteBreadcrumbLayout, type KbSiteBreadcrumbLayout } from '../../utils/kb-site-utils';

  type Ancestor = { title: string; slug: string };
  type Crumb = { title: string; href: string; slug: string | null; spaceSlug?: string };

  type Props = {
    ancestors: Ancestor[];
    currentTitle: string;
    style: TKbSiteBreadcrumbStyle;
    basePath: string;
    rootLabel: string;
    space?: { title: string; href: string; slug: string } | null;
  };

  let { ancestors, currentTitle, style, basePath, rootLabel, space = null }: Props = $props();

  let expanded = $state(false);

  const trail = $derived<Crumb[]>([
    { title: rootLabel, href: basePath, slug: '' },
    ...(space ? [{ title: space.title, href: space.href, slug: null, spaceSlug: space.slug }] : []),
    ...ancestors.map((ancestor) => ({ ...ancestor, href: `${basePath}/${ancestor.slug}` }))
  ]);
  const layouts = $derived(resolveKbSiteBreadcrumbLayout(style, trail.length));
  const parent = $derived(trail[trail.length - 1]);
</script>

{#snippet crumbLink(crumb: Crumb)}
  <a
    href={crumb.href}
    data-kb-link={crumb.slug}
    data-kb-space-link={crumb.spaceSlug}
    class="truncate hover:text-[var(--landing-fg)] hover:underline"
  >
    {crumb.title}
  </a>
{/snippet}

{#snippet render(layout: KbSiteBreadcrumbLayout)}
  {#if layout === 'back'}
    <a
      href={parent.href}
      data-kb-link={parent.slug}
      data-kb-space-link={parent.spaceSlug}
      class="inline-flex items-center gap-1.5 hover:text-[var(--landing-fg)]"
    >
      <ArrowLeftIcon class="custom size-3.5" />
      {$t('kb.site.back_to', { title: parent.title })}
    </a>
  {:else}
    {@const hidesMiddle = layout === 'collapsed' && !expanded && trail.length > 2}
    {@const visible = hidesMiddle ? [trail[0], trail[trail.length - 1]] : trail}
    <ol class="flex min-w-0 flex-wrap items-center gap-1.5">
      {#each visible as crumb, crumbIndex (crumb.href)}
        {#if crumbIndex > 0}<li aria-hidden="true">/</li>{/if}
        {#if hidesMiddle && crumbIndex === 1}
          <li>
            <button
              type="button"
              class="rounded px-1 hover:bg-[var(--landing-card-soft)]"
              aria-label={$t('kb.site.show_path')}
              onclick={() => (expanded = true)}
            >
              …
            </button>
          </li>
          <li aria-hidden="true">/</li>
        {/if}
        <li class="min-w-0">{@render crumbLink(crumb)}</li>
      {/each}
      <li aria-hidden="true">/</li>
      <li class="truncate text-[var(--landing-fg)]" aria-current="page">{currentTitle}</li>
    </ol>
  {/if}
{/snippet}

<nav aria-label="breadcrumb" class="text-sm text-[var(--landing-fg-muted)]">
  {#if layouts.wide === layouts.narrow}
    {@render render(layouts.wide)}
  {:else}
    <div class="hidden @3xl:block">{@render render(layouts.wide)}</div>
    <div class="@3xl:hidden">{@render render(layouts.narrow)}</div>
  {/if}
</nav>

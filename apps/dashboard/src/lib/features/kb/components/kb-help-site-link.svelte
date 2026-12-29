<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { useSidebar } from '@cio/ui/base/sidebar';
  import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import LifeBuoyIcon from '@lucide/svelte/icons/life-buoy';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, getOrgSessionUrl } from '$lib/utils/store/org';
  import { kbSiteApi } from '../api/kb-site.svelte';
  import { resolveKbHelpSiteEntry } from '../utils/kb-help-site-entry';

  interface Props {
    variant: 'sidebar' | 'header';
  }

  let { variant }: Props = $props();

  const sidebar = variant === 'sidebar' ? useSidebar() : null;

  const entry = $derived(
    resolveKbHelpSiteEntry(kbSiteApi.readerSite, $t('kb.site.help_center'), (pathname) =>
      getOrgSessionUrl($currentOrg, pathname)
    )
  );

  $effect(() => {
    const orgId = $currentOrg.id;
    const siteName = $currentOrg.siteName;
    if (!orgId || !siteName) return;

    void kbSiteApi.loadReaderSite(orgId, siteName);
  });
</script>

{#snippet entryIcon(icon: string | null)}
  {#if icon}
    <span class="flex size-4 shrink-0 items-center justify-center text-sm leading-none" aria-hidden="true">{icon}</span>
  {:else}
    <LifeBuoyIcon class="custom size-4 shrink-0" />
  {/if}
{/snippet}

{#snippet menuContent(
  spaces: { id: string; name: string; icon: string | null; pageCount: number; href: string }[],
  href: string
)}
  <DropdownMenu.Label class="text-muted-foreground text-xs font-normal">
    {$t('lms.help_site.spaces_label')}
  </DropdownMenu.Label>
  {#each spaces as space (space.id)}
    <DropdownMenu.Item class="m-0 p-0">
      {#snippet child({ props })}
        <a {...props} href={space.href} class="flex w-full cursor-pointer items-center gap-2 px-2 py-1.5 text-sm">
          {@render entryIcon(space.icon)}
          <span class="min-w-0 flex-1 truncate">{space.name}</span>
          <span class="text-muted-foreground text-xs tabular-nums">
            {$t('lms.help_site.page_count', { count: space.pageCount })}
          </span>
        </a>
      {/snippet}
    </DropdownMenu.Item>
  {/each}
  <DropdownMenu.Separator />
  <DropdownMenu.Item class="m-0 p-0">
    {#snippet child({ props })}
      <a {...props} {href} class="flex w-full cursor-pointer items-center gap-2 px-2 py-1.5 text-sm">
        <ArrowUpRightIcon class="size-4 shrink-0" />
        <span>{$t('lms.help_site.open_site')}</span>
      </a>
    {/snippet}
  </DropdownMenu.Item>
{/snippet}

{#if entry && variant === 'sidebar'}
  <Sidebar.Menu>
    <Sidebar.MenuItem>
      {#if entry.kind === 'space'}
        <Sidebar.MenuButton tooltipContent={entry.label}>
          {#snippet child({ props })}
            <a {...props} href={entry.href} data-testid="lms-help-site-link">
              {@render entryIcon(entry.icon)}
              <span>{entry.label}</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      {:else}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            {#snippet child({ props })}
              <Sidebar.MenuButton
                {...props}
                tooltipContent={entry.label}
                data-testid="lms-help-site-menu-trigger"
                class="ui:data-[state=open]:bg-sidebar-accent ui:data-[state=open]:text-sidebar-accent-foreground cursor-pointer"
              >
                {@render entryIcon(null)}
                <span class="truncate">{entry.label}</span>
                <ChevronsUpDownIcon class="custom ml-auto size-4" />
              </Sidebar.MenuButton>
            {/snippet}
          </DropdownMenu.Trigger>
          <DropdownMenu.Content
            class="min-w-60 rounded-lg"
            side={sidebar?.isMobile ? 'top' : 'right'}
            align="end"
            sideOffset={4}
          >
            {@render menuContent(entry.spaces, entry.href)}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      {/if}
    </Sidebar.MenuItem>
  </Sidebar.Menu>
{:else if entry && variant === 'header'}
  {#if entry.kind === 'space'}
    <Button href={entry.href} variant="outline" class="hidden md:inline-flex" testId="lms-header-help-site-link">
      {@render entryIcon(entry.icon)}
      <span>{entry.label}</span>
    </Button>
  {:else}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button {...props} variant="outline" class="hidden md:inline-flex" testId="lms-header-help-site-menu-trigger">
            {@render entryIcon(null)}
            <span>{entry.label}</span>
            <ChevronDownIcon class="size-4" />
          </Button>
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content class="min-w-60 rounded-lg" align="end" sideOffset={8}>
        {@render menuContent(entry.spaces, entry.href)}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/if}
{/if}

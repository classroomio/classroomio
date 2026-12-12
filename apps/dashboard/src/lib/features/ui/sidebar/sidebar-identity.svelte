<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import * as Popover from '@cio/ui/base/popover';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { useSidebar } from '@cio/ui/base/sidebar';
  import { ChevronsUpDownIcon, HoverableItem } from '@cio/ui/custom/moving-icons';
  import SidebarSwitcher from './sidebar-switcher.svelte';
  import type { SidebarSwitcherConfig } from './utils/types';

  interface Props {
    icon: Component<{ isHovered?: boolean; size?: number; class?: string }>;
    label: string;
    title?: string | null;
    meta?: string;
    switcher: SidebarSwitcherConfig;
    particles?: Snippet;
    labelBadge?: Snippet;
    labelBadgeText?: string;
  }

  let {
    icon: Icon,
    label,
    title = null,
    meta = '',
    switcher,
    particles,
    labelBadge,
    labelBadgeText = ''
  }: Props = $props();

  const descriptionId = $props.id();
  const sidebar = useSidebar();
  const isCollapsed = $derived(!sidebar.open && !sidebar.isMobile);
  const description = $derived([labelBadgeText, title, meta].filter(Boolean).join(', '));

  let open = $state(false);

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (isOpen) {
      switcher.onOpen();
    }
  }
</script>

<Popover.Root bind:open onOpenChange={handleOpenChange}>
  <HoverableItem class="mt-1.5 mb-3">
    {#snippet children(isHovered)}
      <Popover.Trigger>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            title={isCollapsed ? (title ?? label) : undefined}
            aria-label={switcher.switchLabel}
            aria-describedby={description ? descriptionId : undefined}
            aria-haspopup="listbox"
            data-testid="sidebar-identity"
            data-hovered={isHovered}
            class={[
              'identity-card flex w-full cursor-pointer flex-col text-left',
              isCollapsed
                ? 'items-center'
                : 'ui:bg-background ui:border-sidebar-border ui:hover:border-primary/40 mx-0.5 w-[calc(100%-4px)] gap-1.5 rounded-[10px] border p-3 transition-colors'
            ]}
          >
            <span class="flex w-full items-center gap-2">
              <span class="identity-tile relative flex-none">
                <span class="ui:bg-primary/10 ui:text-primary grid size-[26px] place-items-center rounded-[7px]">
                  <Icon {isHovered} size={15} class="custom" />
                </span>
                {#if particles && !isCollapsed}
                  <span class="identity-particles" aria-hidden="true">
                    {@render particles()}
                  </span>
                {/if}
              </span>
              {#if !isCollapsed}
                <span class="ui:text-primary truncate text-xs font-semibold">{label}</span>
                {#if labelBadge}
                  {@render labelBadge()}
                {/if}
                <span
                  class={[
                    'ml-auto flex transition-colors',
                    isHovered || open ? 'ui:text-foreground' : 'ui:text-muted-foreground'
                  ]}
                >
                  <ChevronsUpDownIcon size={16} animate={isHovered} ariaHidden class="custom" />
                </span>
              {/if}
            </span>

            {#if description}
              <span id={descriptionId} class="sr-only">{description}</span>
            {/if}

            {#if !isCollapsed}
              <span class="flex w-full flex-col gap-1.5" aria-hidden="true">
                {#if title}
                  <span class="ui:text-foreground line-clamp-2 text-[13px] leading-[1.35] font-semibold">{title}</span>
                  {#if meta}
                    <span class="ui:text-muted-foreground truncate text-xs">{meta}</span>
                  {/if}
                {:else}
                  <Skeleton class="h-4 w-32" />
                  <Skeleton class="h-3 w-20" />
                {/if}
              </span>
            {/if}
          </button>
        {/snippet}
      </Popover.Trigger>
    {/snippet}
  </HoverableItem>

  <Popover.Content
    side={isCollapsed ? 'right' : 'bottom'}
    align="start"
    sideOffset={8}
    class="w-80! rounded-[14px]! p-2! shadow-[0_14px_34px_-14px_rgba(23,20,15,0.25)]!"
  >
    <SidebarSwitcher config={switcher} onNavigate={() => (open = false)} />
  </Popover.Content>
</Popover.Root>

<style>
  .identity-tile > span:first-child {
    transition: transform 0.5s cubic-bezier(0.3, 1.7, 0.5, 1) 0.1s;
  }

  .identity-card[data-hovered='true'] .identity-tile > span:first-child {
    transform: rotate(-8deg) scale(1.1);
  }

  .identity-particles {
    position: absolute;
    inset: 0;
    z-index: 5;
    pointer-events: none;
  }

  .identity-particles :global(.identity-particle) {
    position: absolute;
    left: 50%;
    top: 50%;
    opacity: 0;
  }

  .identity-card[data-hovered='true'] .identity-particles :global(.identity-particle) {
    animation: identity-particle-in 0.55s cubic-bezier(0.3, 1.7, 0.5, 1) calc(var(--delay, 0s) + 0.12s) both;
  }

  @keyframes identity-particle-in {
    from {
      opacity: 0;
      transform: translate(-50%, -50%) scale(0.3);
    }

    to {
      opacity: 1;
      transform: translate(calc(-50% + var(--tx)), calc(-50% + var(--ty))) rotate(var(--rotate, 0deg)) scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .identity-card :global(*) {
      animation-duration: 0.01s !important;
      animation-delay: 0s !important;
      transition: none !important;
    }
  }
</style>

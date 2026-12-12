<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { TSiteHeader } from '@cio/utils/validation/site';
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import SiteButton from '../primitives/site-button.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';

  interface Props {
    header: TSiteHeader;
    authSlot?: Snippet;
  }

  let { header, authSlot }: Props = $props();

  const ctx = getSiteRenderContext();

  const COLLAPSE_WIDTHS = {
    768: {
      nav: 'ui:hidden ui:@[768px]:block',
      inline: 'ui:hidden ui:@[768px]:inline-flex',
      burger: 'ui:@[768px]:hidden'
    },
    1024: {
      nav: 'ui:hidden ui:@[1024px]:block',
      inline: 'ui:hidden ui:@[1024px]:inline-flex',
      burger: 'ui:@[1024px]:hidden'
    },
    1180: {
      nav: 'ui:hidden ui:@[1180px]:block',
      inline: 'ui:hidden ui:@[1180px]:inline-flex',
      burger: 'ui:@[1180px]:hidden'
    },
    1280: {
      nav: 'ui:hidden ui:@[1280px]:block',
      inline: 'ui:hidden ui:@[1280px]:inline-flex',
      burger: 'ui:@[1280px]:hidden'
    },
    1440: {
      nav: 'ui:hidden ui:@[1440px]:block',
      inline: 'ui:hidden ui:@[1440px]:inline-flex',
      burger: 'ui:@[1440px]:hidden'
    },
    never: { nav: 'ui:hidden', inline: 'ui:hidden', burger: '' }
  } as const;

  const CHARACTER_WIDTH = 7.5;
  const CTA_CHARACTER_WIDTH = 6.9;
  const AUTH_WIDTH = 150;
  const LAYOUT_WIDTH = 96;
  const SAFETY_FACTOR = 1.04;

  let openId = $state<string | null>(null);
  let hoverOpenedId: string | null = null;
  let mobileOpen = $state(false);
  let rootElement = $state<HTMLElement | null>(null);

  const logoText = $derived(header.logo.text?.trim() || ctx.orgName);
  const logoImage = $derived(header.logo.image?.url ?? ctx.logoUrl);
  const ctaButton = $derived(
    header.cta
      ? { id: 'header-cta', label: header.cta.label, link: header.cta.link, variant: header.cta.variant }
      : undefined
  );
  const overlay = $derived(header.transparentOverHero && !ctx.editing);

  /**
   * The header collapses to the mobile drawer below the narrowest container width that fits the whole desktop row,
   * estimated from the label lengths, so a long menu never wraps and a short one keeps its inline links on tablets.
   */
  const collapse = $derived.by(() => {
    const logoWidth = (logoText?.length ?? 0) * 9 + (logoImage ? 38 : 0);
    const navWidth = header.items.reduce(
      (total, item) => total + item.label.length * CHARACTER_WIDTH + 24 + (item.kind === 'link' ? 0 : 18),
      0
    );
    const secondaryWidth = header.secondaryLink ? header.secondaryLink.label.length * CHARACTER_WIDTH + 12 : 0;
    const ctaWidth = header.cta ? header.cta.label.length * CTA_CHARACTER_WIDTH + 40 : 0;
    const authWidth = authSlot ? AUTH_WIDTH : 0;
    const required = (logoWidth + navWidth + secondaryWidth + ctaWidth + authWidth + LAYOUT_WIDTH) * SAFETY_FACTOR;
    const width = ([768, 1024, 1180, 1280, 1440] as const).find((candidate) => candidate >= required);

    return COLLAPSE_WIDTHS[width ?? 'never'];
  });

  function closeAll() {
    openId = null;
    hoverOpenedId = null;
    mobileOpen = false;
  }

  function toggle(id: string) {
    const isHoverOpened = hoverOpenedId === id;

    hoverOpenedId = null;

    if (isHoverOpened) return;

    openId = openId === id ? null : id;
  }

  function openOnHover(id: string) {
    if (openId === id) return;

    openId = id;
    hoverOpenedId = id;
  }

  function closeOnLeave(id: string) {
    if (openId !== id) return;

    openId = null;
    hoverOpenedId = null;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;

    const hadOpen = openId !== null || mobileOpen;
    const trigger = rootElement?.querySelector<HTMLElement>('[aria-expanded="true"]');
    closeAll();
    if (hadOpen) trigger?.focus();
  }

  function handleTriggerKeydown(event: KeyboardEvent, id: string) {
    if (event.key !== 'ArrowDown') return;

    event.preventDefault();
    openId = id;
    const panel = (event.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>('[data-panel] a');
    queueMicrotask(() => panel?.focus());
  }

  function handleFocusout(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (next && rootElement?.contains(next)) return;

    closeAll();
  }

  /**
   * Closes menus on a click outside the header. The event path is read rather than the target's current position,
   * because the click that opens the drawer also swaps the icon it landed on out of the DOM.
   */
  function handleWindowClick(event: MouseEvent) {
    if (rootElement && event.composedPath().includes(rootElement)) return;

    closeAll();
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<header
  bind:this={rootElement}
  onfocusout={handleFocusout}
  class={cn(
    'ui:@container ui:z-50 ui:w-full ui:border-b ui:border-[var(--landing-border)]',
    overlay
      ? 'ui:absolute ui:inset-x-0 ui:top-0 ui:bg-transparent ui:border-transparent'
      : header.sticky
        ? 'ui:sticky ui:top-0 ui:bg-[var(--landing-bg)]/90 ui:backdrop-blur'
        : 'ui:relative ui:bg-[var(--landing-bg)]'
  )}
>
  <div
    class="ui:mx-auto ui:flex ui:h-16 ui:max-w-[1440px] ui:items-center ui:justify-between ui:gap-6 ui:px-5 ui:@[768px]:px-6"
  >
    <a href="/" class="ui:flex ui:shrink-0 ui:items-center ui:gap-2.5 ui:text-[var(--landing-fg)] ui:no-underline">
      {#if logoImage}
        <img src={logoImage} alt={header.logo.image?.alt || logoText} class="ui:h-7 ui:w-auto ui:shrink-0" />
      {/if}
      {#if logoText && (!logoImage || header.logo.text)}
        <span class="ui:whitespace-nowrap ui:text-base ui:font-semibold">{logoText}</span>
      {/if}
    </a>

    <nav aria-label={ctx.label('mainNavigation')} class={cn('ui:min-w-0 ui:flex-1', collapse.nav)}>
      <ul class="ui:m-0 ui:flex ui:list-none ui:items-center ui:gap-1 ui:p-0">
        {#each header.items as item (item.id)}
          <li
            class="ui:relative ui:shrink-0"
            onmouseenter={() => item.kind !== 'link' && openOnHover(item.id)}
            onmouseleave={() => closeOnLeave(item.id)}
          >
            {#if item.kind === 'link'}
              <a
                href={ctx.href(item.link)}
                class="ui:inline-flex ui:whitespace-nowrap ui:rounded-md ui:px-3 ui:py-2 ui:text-sm ui:text-[var(--landing-fg-muted)] ui:no-underline ui:transition-colors ui:hover:text-[var(--landing-fg)]"
              >
                {item.label}
              </a>
            {:else}
              <button
                type="button"
                aria-expanded={openId === item.id}
                aria-controls={'site-nav-' + item.id}
                onclick={() => toggle(item.id)}
                onkeydown={(event) => handleTriggerKeydown(event, item.id)}
                class="ui:inline-flex ui:cursor-pointer ui:items-center ui:gap-1 ui:whitespace-nowrap ui:rounded-md ui:px-3 ui:py-2 ui:text-sm ui:text-[var(--landing-fg-muted)] ui:transition-colors ui:hover:text-[var(--landing-fg)]"
              >
                {item.label}
                <SiteIcon
                  name="chevron-down"
                  class={cn('ui:size-3.5 ui:transition-transform', openId === item.id && 'ui:rotate-180')}
                />
              </button>

              {#if openId === item.id}
                {#if item.kind === 'dropdown'}
                  <ul
                    id={'site-nav-' + item.id}
                    data-panel
                    class="ui:absolute ui:left-0 ui:top-full ui:z-50 ui:m-0 ui:min-w-72 ui:list-none ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-card)] ui:p-2 ui:shadow-lg ui:rounded-[var(--landing-radius-card)]"
                  >
                    {#each item.children as child (child.id)}
                      <li>
                        <a
                          href={ctx.href(child.link)}
                          class="ui:block ui:rounded-md ui:px-3 ui:py-2.5 ui:text-[var(--landing-fg)] ui:no-underline ui:hover:bg-[var(--landing-bg-section)]"
                        >
                          <span class="ui:block ui:text-sm ui:font-medium">{child.label}</span>
                          {#if child.description}
                            <span class="ui:mt-0.5 ui:block ui:text-xs ui:text-[var(--landing-fg-muted)]"
                              >{child.description}</span
                            >
                          {/if}
                        </a>
                      </li>
                    {/each}
                  </ul>
                {:else}
                  <div
                    id={'site-nav-' + item.id}
                    data-panel
                    class="ui:fixed ui:inset-x-0 ui:top-16 ui:z-50 ui:border-y ui:border-[var(--landing-border)] ui:bg-[var(--landing-card)] ui:shadow-lg"
                  >
                    <div
                      class="ui:mx-auto ui:grid ui:max-w-[1200px] ui:gap-8 ui:px-8 ui:py-8 ui:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]"
                    >
                      {#each item.columns as column (column.id)}
                        <div class="ui:min-w-0">
                          <p
                            class="ui:m-0 ui:mb-3 ui:text-xs ui:font-semibold ui:text-[var(--landing-fg-faint)] ui:[letter-spacing:var(--landing-eyebrow-tracking)] ui:[text-transform:var(--landing-eyebrow-case)]"
                          >
                            {#if column.link}
                              <a href={ctx.href(column.link)} class="ui:text-inherit ui:no-underline ui:hover:underline"
                                >{column.heading}</a
                              >
                            {:else}
                              {column.heading}
                            {/if}
                          </p>
                          <ul class="ui:m-0 ui:flex ui:list-none ui:flex-col ui:gap-1 ui:p-0">
                            {#each column.items as entry (entry.id)}
                              <li>
                                <a
                                  href={ctx.href(entry.link)}
                                  class="ui:block ui:rounded-md ui:px-2 ui:py-2 ui:text-[var(--landing-fg)] ui:no-underline ui:hover:bg-[var(--landing-bg-section)]"
                                >
                                  <span class="ui:block ui:text-sm ui:font-medium">{entry.label}</span>
                                  {#if entry.description}
                                    <span
                                      class="ui:mt-0.5 ui:block ui:text-xs ui:leading-snug ui:text-[var(--landing-fg-muted)]"
                                      >{entry.description}</span
                                    >
                                  {/if}
                                </a>
                              </li>
                            {/each}
                          </ul>
                          {#if column.more}
                            <a
                              href={ctx.href(column.more.link)}
                              class="ui:mt-3 ui:inline-flex ui:items-center ui:gap-1 ui:text-sm ui:font-medium ui:text-[var(--landing-accent)] ui:no-underline ui:hover:underline"
                            >
                              {column.more.label}
                              <SiteIcon name="arrow-right" class="ui:size-3.5" />
                            </a>
                          {/if}
                        </div>
                      {/each}
                      {#if item.promo}
                        <div class="ui:rounded-[var(--landing-radius-card)] ui:bg-[var(--landing-bg-section)] ui:p-5">
                          <p class="ui:m-0 ui:text-base ui:font-semibold ui:text-[var(--landing-fg)]">
                            {item.promo.title}
                          </p>
                          {#if item.promo.text}
                            <p class="ui:m-0 ui:mt-2 ui:text-sm ui:text-[var(--landing-fg-muted)]">{item.promo.text}</p>
                          {/if}
                          {#if item.promo.button}
                            <a
                              href={ctx.href(item.promo.button.link)}
                              class="ui:mt-4 ui:inline-flex ui:items-center ui:gap-1 ui:text-sm ui:font-semibold ui:text-[var(--landing-fg)] ui:underline"
                            >
                              {item.promo.button.label}
                            </a>
                          {/if}
                        </div>
                      {/if}
                    </div>
                  </div>
                {/if}
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    </nav>

    <div class="ui:flex ui:shrink-0 ui:items-center ui:gap-3">
      {#if header.secondaryLink}
        <a
          href={ctx.href(header.secondaryLink.link)}
          class={cn(
            'ui:whitespace-nowrap ui:text-sm ui:text-[var(--landing-fg-muted)] ui:no-underline ui:hover:text-[var(--landing-fg)]',
            collapse.inline
          )}
        >
          {header.secondaryLink.label}
        </a>
      {/if}
      {#if authSlot}
        {@render authSlot()}
      {/if}
      {#if ctaButton}
        <span class={cn('ui:whitespace-nowrap', collapse.inline)}><SiteButton button={ctaButton} size="md" /></span>
      {/if}
      <button
        type="button"
        class={cn(
          'ui:inline-flex ui:size-9 ui:cursor-pointer ui:items-center ui:justify-center ui:rounded-md ui:border ui:border-[var(--landing-border)] ui:text-[var(--landing-fg)]',
          collapse.burger
        )}
        aria-expanded={mobileOpen}
        aria-controls="site-mobile-nav"
        aria-label={mobileOpen ? ctx.label('closeMenu') : ctx.label('openMenu')}
        onclick={() => (mobileOpen = !mobileOpen)}
      >
        <SiteIcon name={mobileOpen ? 'x' : 'menu'} class="ui:size-5" />
      </button>
    </div>
  </div>

  {#if mobileOpen}
    <nav
      id="site-mobile-nav"
      aria-label={ctx.label('mainNavigation')}
      class={cn(
        'ui:max-h-[calc(100dvh-4rem)] ui:overflow-y-auto ui:border-t ui:border-[var(--landing-border)] ui:bg-[var(--landing-bg)] ui:px-5 ui:py-4',
        collapse.burger
      )}
    >
      <ul class="ui:m-0 ui:flex ui:list-none ui:flex-col ui:gap-1 ui:p-0">
        {#each header.items as item (item.id)}
          <li>
            {#if item.kind === 'link'}
              <a
                href={ctx.href(item.link)}
                class="ui:block ui:rounded-md ui:px-2 ui:py-3 ui:text-base ui:text-[var(--landing-fg)] ui:no-underline"
              >
                {item.label}
              </a>
            {:else}
              <button
                type="button"
                aria-expanded={openId === item.id}
                onclick={() => toggle(item.id)}
                class="ui:flex ui:w-full ui:cursor-pointer ui:items-center ui:justify-between ui:rounded-md ui:px-2 ui:py-3 ui:text-left ui:text-base ui:text-[var(--landing-fg)]"
              >
                {item.label}
                <SiteIcon
                  name="chevron-down"
                  class={cn('ui:size-4 ui:transition-transform', openId === item.id && 'ui:rotate-180')}
                />
              </button>
              {#if openId === item.id}
                <ul
                  class="ui:m-0 ui:mb-2 ui:flex ui:list-none ui:flex-col ui:gap-1 ui:border-l ui:border-[var(--landing-border)] ui:py-1 ui:pl-4"
                >
                  {#if item.kind === 'dropdown'}
                    {#each item.children as child (child.id)}
                      <li>
                        <a
                          href={ctx.href(child.link)}
                          class="ui:block ui:py-2 ui:text-sm ui:text-[var(--landing-fg-muted)] ui:no-underline"
                          >{child.label}</a
                        >
                      </li>
                    {/each}
                  {:else}
                    {#each item.columns as column (column.id)}
                      <li class="ui:pt-2 ui:text-xs ui:font-semibold ui:text-[var(--landing-fg-faint)]">
                        {column.heading}
                      </li>
                      {#each column.items as entry (entry.id)}
                        <li>
                          <a
                            href={ctx.href(entry.link)}
                            class="ui:block ui:py-2 ui:text-sm ui:text-[var(--landing-fg-muted)] ui:no-underline"
                            >{entry.label}</a
                          >
                        </li>
                      {/each}
                    {/each}
                  {/if}
                </ul>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
      {#if header.secondaryLink}
        <a
          href={ctx.href(header.secondaryLink.link)}
          class="ui:mt-2 ui:block ui:rounded-md ui:border-t ui:border-[var(--landing-border)] ui:px-2 ui:pt-4 ui:pb-3 ui:text-base ui:text-[var(--landing-fg)] ui:no-underline"
        >
          {header.secondaryLink.label}
        </a>
      {/if}
      {#if ctaButton}
        <div class="ui:mt-4"><SiteButton button={ctaButton} size="lg" /></div>
      {/if}
    </nav>
  {/if}
</header>

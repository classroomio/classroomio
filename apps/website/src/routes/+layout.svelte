<script lang="ts">
  import { dev } from '$app/environment';
  import { onNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { Footer, Navigation, NotFound } from '$lib/components';
  import { initPosthog } from '$lib/utils/posthog/browser';
  import { initUserJot } from '$lib/utils/userjot';
  import extend from 'just-extend';
  import { getSitePageMetaTags } from '$lib/utils/page-meta';
  import { getPageStylesheets, PAGE_STYLESHEETS } from '$lib/utils/page-stylesheets';
  import { onMount, tick } from 'svelte';
  import { MetaTags } from 'svelte-meta-tags';
  import { SvelteSet } from 'svelte/reactivity';

  import '../app.css';

  let { children, data } = $props();

  const STYLESHEET_WAIT_LIMIT_MS = 4000;

  const mountedStylesheets = new SvelteSet(getPageStylesheets(page.route.id));
  const stylesheetLoads = new Map<string, Promise<void>>();
  const failedStylesheets = new Set<string>();

  let activeStylesheets = $derived(getPageStylesheets(page.route.id));
  let renderedStylesheets = $derived(PAGE_STYLESHEETS.filter((href) => mountedStylesheets.has(href)));

  function trackStylesheet(link: HTMLLinkElement) {
    const href = link.getAttribute('href') ?? '';
    const loaded = link.sheet
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          link.addEventListener('load', () => resolve(), { once: true });
          link.addEventListener(
            'error',
            () => {
              failedStylesheets.add(href);
              resolve();
            },
            { once: true }
          );
        });

    failedStylesheets.delete(href);
    stylesheetLoads.set(href, loaded);
  }

  /** Unmounts stylesheets that failed to load, so mounting them again requests them afresh. */
  async function dropFailedStylesheets(hrefs: string[]) {
    const failed = hrefs.filter((href) => failedStylesheets.has(href));
    if (failed.length === 0) return;

    failed.forEach((href) => mountedStylesheets.delete(href));
    await tick();
  }

  /** Mounts the stylesheets switched off and resolves once they have loaded, or after the wait limit. */
  async function loadStylesheets(hrefs: string[]) {
    await dropFailedStylesheets(hrefs);
    hrefs.forEach((href) => mountedStylesheets.add(href));
    await tick();

    const loads = hrefs.map((href) => stylesheetLoads.get(href) ?? Promise.resolve());
    const waitLimit = new Promise<void>((resolve) => setTimeout(resolve, STYLESHEET_WAIT_LIMIT_MS));
    await Promise.race([Promise.all(loads), waitLimit]);
  }

  onNavigate((navigation) => loadStylesheets(getPageStylesheets(navigation.to?.route.id)));

  onMount(() => {
    if (dev) {
      localStorage.setItem('umami.disabled', '1');
      return;
    }

    initPosthog();
    initUserJot();
  });

  let sitePageMetaTags = $derived(getSitePageMetaTags(page.url.pathname));
  let metaTags = $derived(extend(true, {}, data.baseMetaTags, sitePageMetaTags, page.data.pageMetaTags));
</script>

<MetaTags {...metaTags} />

<svelte:head>
  <link rel="describedby" type="text/plain" href="/llms.txt" />
  {#each renderedStylesheets as href (href)}
    <link
      rel="stylesheet"
      {href}
      media={activeStylesheets.includes(href) ? undefined : 'not all'}
      use:trackStylesheet
    />
  {/each}
</svelte:head>

<div class="bg-white">
  <div class="sticky top-0 z-50" style="--nav-banner-offset: 2.5rem;">
    <a
      href="https://www.producthunt.com/posts/classroomio-3"
      target="_blank"
      rel="noopener noreferrer"
      class="flex h-10 items-center justify-center gap-1.5 overflow-hidden bg-[#0542cc] px-3 text-[14px] leading-none font-medium whitespace-nowrap transition-colors hover:bg-[#0233bd]"
      style="color: #fff;"
      data-product-hunt-banner
    >
      <span class="truncate"
        >We're live on Product Hunt —
        <span class="underline decoration-white underline-offset-2">we'd love your support</span></span
      >
      <span aria-hidden="true">→</span>
    </a>

    <Navigation stars={data.stars} />
  </div>

  {#if page.status === 404}
    <NotFound className="mt-5" />
  {:else}
    {@render children?.()}
  {/if}

  <Footer />
</div>

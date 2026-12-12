<script lang="ts">
  import { env } from '$env/dynamic/public';
  import { SITE_THEME_MONO_FONT_TOKENS, SITE_THEME_TEXT_FONT_TOKENS } from '@cio/utils/validation/site';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { SITE_DEVICE_WIDTHS } from '../../utils/constants';
  import IframeCanvas from './iframe-canvas.svelte';
  import InprocessCanvas from './inprocess-canvas.svelte';

  const session = getSiteEditorContext();
  const store = $derived(session.store!);

  const fitPadding = 48;

  let viewportWidth = $state(0);
  let viewportHeight = $state(0);

  const frameWidth = $derived(SITE_DEVICE_WIDTHS[store.breakpoint]);
  const scale = $derived(
    session.zoom === 'fit' ? Math.min(1, Math.max(0.1, (viewportWidth - fitPadding) / frameWidth)) : session.zoom / 100
  );
  const previewBaseUrl = env.PUBLIC_SITE_PREVIEW_URL ?? '';

  const fontFamilies = $derived.by(() => {
    const tokens = [...SITE_THEME_TEXT_FONT_TOKENS, ...SITE_THEME_MONO_FONT_TOKENS];
    const overrides = session.theme.overrides as Record<string, string | undefined>;

    return [...new Set(tokens.map((token) => overrides[token]).filter((family): family is string => Boolean(family)))];
  });
  const fontsHref = $derived(
    fontFamilies.length > 0
      ? `https://fonts.googleapis.com/css2?${fontFamilies.map((family) => `family=${encodeURIComponent(family)}:wght@400;500;600;700`).join('&')}&display=swap`
      : null
  );

  function handleBackgroundClick(event: MouseEvent) {
    if (event.target === event.currentTarget) store.select(null);
  }
</script>

<svelte:head>
  {#if fontsHref}
    <link rel="stylesheet" href={fontsHref} />
  {/if}
</svelte:head>

<div
  class="ui:bg-muted relative h-full overflow-auto"
  bind:clientWidth={viewportWidth}
  bind:clientHeight={viewportHeight}
  role="presentation"
  onclick={handleBackgroundClick}
  data-testid="site-canvas"
>
  {#if previewBaseUrl}
    <IframeCanvas {previewBaseUrl} {frameWidth} {scale} {viewportHeight} />
  {:else}
    <InprocessCanvas {frameWidth} {scale} />
  {/if}
</div>

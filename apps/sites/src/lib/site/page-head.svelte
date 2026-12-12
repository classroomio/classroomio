<script lang="ts">
  import type { PageMeta } from './seo';

  interface Props {
    meta: PageMeta;
    siteName: string;
    jsonLd?: string | null;
    favicon?: string | null;
  }

  let { meta, siteName, jsonLd = null, favicon = null }: Props = $props();
</script>

<svelte:head>
  <title>{meta.title}</title>
  {#if meta.description}
    <meta name="description" content={meta.description} />
  {/if}
  <link rel="canonical" href={meta.canonical} />
  <meta name="robots" content={meta.noindex ? 'noindex, nofollow' : 'index, follow'} />
  {#if favicon}
    <link rel="icon" href={favicon} />
  {/if}
  <meta property="og:type" content={meta.ogType ?? 'website'} />
  {#if meta.publishedTime}
    <meta property="article:published_time" content={meta.publishedTime} />
  {/if}
  {#if meta.modifiedTime}
    <meta property="article:modified_time" content={meta.modifiedTime} />
  {/if}
  <meta property="og:site_name" content={siteName} />
  <meta property="og:title" content={meta.title} />
  {#if meta.description}
    <meta property="og:description" content={meta.description} />
  {/if}
  <meta property="og:url" content={meta.canonical} />
  {#if meta.ogImage}
    <meta property="og:image" content={meta.ogImage} />
    {#if meta.ogImageAlt}
      <meta property="og:image:alt" content={meta.ogImageAlt} />
    {/if}
    {#if meta.ogImageSize}
      <meta property="og:image:width" content={String(meta.ogImageSize.width)} />
      <meta property="og:image:height" content={String(meta.ogImageSize.height)} />
    {/if}
  {/if}
  <meta name="twitter:card" content={meta.ogImage ? 'summary_large_image' : 'summary'} />
  <meta name="twitter:title" content={meta.title} />
  {#if meta.description}
    <meta name="twitter:description" content={meta.description} />
  {/if}
  {#if meta.ogImage}
    <meta name="twitter:image" content={meta.ogImage} />
    {#if meta.ogImageAlt}
      <meta name="twitter:image:alt" content={meta.ogImageAlt} />
    {/if}
  {/if}
  {#if jsonLd}
    {@html '<script type="application/ld+json">' + jsonLd + '</scr' + 'ipt>'}
  {/if}
</svelte:head>

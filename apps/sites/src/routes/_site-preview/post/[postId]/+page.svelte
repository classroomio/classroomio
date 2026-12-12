<script lang="ts">
  import { SitePostArticle } from '@cio/ui/custom/site-builder';
  import { EMPTY_SITE_DOCUMENT } from '$lib/site/document';
  import { page } from '$app/state';
  import SiteView from '$lib/site/site-view.svelte';

  let { data } = $props();
</script>

<svelte:head>
  <title>{data.view.post.title}</title>
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

{#snippet article()}
  <SitePostArticle
    title={data.view.post.title}
    bodyHtml={data.view.post.bodyHtml}
    cover={data.view.post.cover}
    publishedAt={data.view.post.publishedAt}
    authorName={data.view.post.authorName}
    readMinutes={data.view.post.readMinutes}
    tags={data.view.post.tags}
    related={data.view.post.related}
    postsHref={'/' + data.view.postsPath}
  />
{/snippet}

<SiteView
  org={data.view.org}
  chrome={data.view.chrome}
  theme={data.view.theme}
  document={EMPTY_SITE_DOCUMENT}
  renderData={{}}
  postsPath={data.view.postsPath}
  main={article}
  pageId=""
  pathname={page.url.pathname}
  embedSrc={() => ''}
  preview
/>

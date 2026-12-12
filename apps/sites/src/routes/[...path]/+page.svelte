<script lang="ts">
  import { SitePostArticle } from '@cio/ui/custom/site-builder';
  import { EMPTY_SITE_DOCUMENT } from '$lib/site/document';
  import { page } from '$app/state';
  import PageHead from '$lib/site/page-head.svelte';
  import SiteView from '$lib/site/site-view.svelte';

  let { data, form } = $props();
</script>

<PageHead meta={data.meta} siteName={data.siteName} jsonLd={data.view.jsonLd} favicon={data.favicon} />

{#if data.kind === 'post'}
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
  />
{:else}
  <SiteView
    org={data.view.org}
    chrome={data.view.chrome}
    theme={data.view.theme}
    document={data.view.page.document}
    renderData={data.view.renderData}
    postsPath={data.view.postsPath}
    tracking={data.view.tracking}
    pageId={data.view.page.id}
    pathname={page.url.pathname}
    embedSrc={(blockId) =>
      '/_site-embed/' + encodeURIComponent(blockId) + '?path=' + encodeURIComponent(data.view.page.slug)}
    initialForm={form ? { blockId: form.blockId, status: form.status } : null}
  />
{/if}

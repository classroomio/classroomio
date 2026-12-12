<script lang="ts">
  import { page } from '$app/state';
  import PageHead from '$lib/site/page-head.svelte';
  import SiteView from '$lib/site/site-view.svelte';

  let { data } = $props();
</script>

<PageHead meta={data.meta} siteName={data.siteName} jsonLd={data.view.jsonLd} favicon={data.favicon} />

<SiteView
  org={data.view.org}
  chrome={data.view.chrome}
  theme={data.view.theme}
  document={data.view.page.document}
  renderData={data.view.renderData}
  postsPath={data.view.postsPath}
  course={data.view.course}
  tracking={data.view.tracking}
  pageId={data.view.page.id}
  pathname={page.url.pathname}
  embedSrc={(blockId) =>
    '/_site-embed/' + encodeURIComponent(blockId) + '?path=' + encodeURIComponent(page.url.pathname.replace(/^\//, ''))}
/>

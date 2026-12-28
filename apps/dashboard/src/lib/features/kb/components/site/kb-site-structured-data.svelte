<script lang="ts">
  import { serializeKbJsonLd, type KbJsonLd } from '../../utils/kb-site-seo';

  let { items }: { items: KbJsonLd[] } = $props();

  const scripts = $derived(
    items.map((item) => `<script type="application/ld+json">${serializeKbJsonLd(item)}<\/script>`).join('')
  );
</script>

<svelte:head>
  {@html scripts}
</svelte:head>

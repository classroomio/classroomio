<script lang="ts">
  import { page } from '$app/state';
  import { searchStore } from '../store/search-store.svelte';

  const scope = $derived(page.url.pathname.startsWith('/lms') ? 'lms' : 'org');
  const isKbWorkspace = $derived(/\/kb(?:\/|$)/.test(page.url.pathname));

  function handleKeydown(event: KeyboardEvent) {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') {
      return;
    }

    // Pages workspace registers its own pages-only search modal on ⌘K.
    if (isKbWorkspace) {
      return;
    }

    event.preventDefault();
    searchStore.toggle(scope);
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { searchStore } from '$features/search/store/search-store.svelte';
  import { kbApi } from '../api';
  import { KB_ASK_ENABLED } from '../utils/kb-flags';
  import type { KbPaletteAction } from '../utils/types';
  import KbPageSearchModal from './kb-page-search-modal.svelte';

  let paletteOpen = $state(false);
  let isCreating = false;

  const actions = $derived<KbPaletteAction[]>([
    { id: 'new-page', label: $t('kb.palette.new_page'), hint: 'C', run: () => void createPage() },
    {
      id: 'needs-review',
      label: $t('kb.sidebar.needs_review'),
      run: () => void goto(resolve(`${$currentOrgPath}/kb?tab=review`, {}))
    },
    {
      id: 'help-site',
      label: $t('kb.palette.help_site_settings'),
      run: () => void goto(resolve(`${$currentOrgPath}/kb/appearance`, {}))
    }
  ]);

  function kbPageHref(kbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${kbPageId}`, {});
  }

  async function createPage() {
    if (isCreating) return;

    isCreating = true;
    const created = await kbApi.createOrganizationKbPage(t.get('kb.org.new_page_title'));
    isCreating = false;

    if (created) await goto(kbPageHref(created.id));
  }

  function isTypingTarget(target: EventTarget | null) {
    return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function handleKeydown(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      event.stopPropagation();
      searchStore.close();
      paletteOpen = !paletteOpen;
      return;
    }

    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
    if (paletteOpen || isTypingTarget(event.target) || document.querySelector('[role="dialog"], [role="menu"]')) return;

    if (event.key === '/') {
      event.preventDefault();
      paletteOpen = true;
      return;
    }

    if (event.key === 'c' || event.key === 'C') {
      event.preventDefault();
      void createPage();
      return;
    }

    if (event.key === ']') {
      event.preventDefault();
      window.dispatchEvent(new Event('kb:toggle-details'));
    }
  }

  onMount(() => {
    const openPalette = () => {
      paletteOpen = true;
    };

    window.addEventListener('kb:open-search', openPalette);

    return () => window.removeEventListener('kb:open-search', openPalette);
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<KbPageSearchModal
  bind:open={paletteOpen}
  {kbPageHref}
  {actions}
  askEnabled={KB_ASK_ENABLED}
  onAsk={(question) => window.dispatchEvent(new CustomEvent('kb:ask', { detail: { question } }))}
/>

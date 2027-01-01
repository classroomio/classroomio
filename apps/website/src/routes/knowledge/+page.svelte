<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import KbPage from '$lib/features/knowledge-base/components/kb-page.svelte';

  onMount(() => loadPrototypeScripts(['/home/flow.js']));
</script>

<PrototypeHead />

<KbPage />

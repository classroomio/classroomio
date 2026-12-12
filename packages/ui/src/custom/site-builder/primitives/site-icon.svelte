<script lang="ts">
  import { resolveSiteIcon } from './icons';

  let { name, class: className = 'ui:size-5' }: { name?: string; class?: string } = $props();

  const Icon = $derived(resolveSiteIcon(name));
</script>

<Icon class={className} />

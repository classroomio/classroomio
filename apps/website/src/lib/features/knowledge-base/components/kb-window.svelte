<script lang="ts">
  import type { Snippet } from 'svelte';
  import Lock from '@lucide/svelte/icons/lock';

  let { url, class: className = '', children }: { url: string; class?: string; children: Snippet } = $props();
</script>

<div class="kbm-window {className}">
  <div class="kbm-chrome">
    <span class="kbm-dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="kbm-url"><Lock size={11} strokeWidth={2.2} />{url}</span>
  </div>
  <div class="kbm-body">
    {@render children()}
  </div>
</div>

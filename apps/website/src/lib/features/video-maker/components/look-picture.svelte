<script lang="ts">
  import { LOOKS } from '../boards';
  import type { Look } from '../types';

  let { look, version = 0 }: { look: Look; version?: number } = $props();

  const row = $derived(LOOKS.findIndex((option) => option.key === look));
</script>

<i class="vm-look-picture" style="--row:{row};--version:{version}" aria-hidden="true"></i>

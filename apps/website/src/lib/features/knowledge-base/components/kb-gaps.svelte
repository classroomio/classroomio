<script lang="ts">
  import { KB_GAPS } from '../content';

  let { dark = false }: { dark?: boolean } = $props();
</script>

<ul class="kb-gaps" class:dark>
  {#each KB_GAPS as gap, index}
    <li data-rv style="--rv:{index % 4}">
      <b>{gap.title}</b>
      <p>{gap.description}</p>
    </li>
  {/each}
</ul>

<script lang="ts">
  import { LOOKS } from '../boards';
  import type { Look } from '../types';
  import LookPicture from './look-picture.svelte';

  interface Props {
    look: Look;
    version?: number;
    compact?: boolean;
  }

  let { look = $bindable(), version = $bindable(0), compact = false }: Props = $props();

  const chosen = $derived(LOOKS.find((option) => option.key === look) ?? LOOKS[0]);

  function chooseLook(next: Look) {
    if (next === look) return;

    look = next;
    version = 0;
  }
</script>

<div class="vm-looks" class:compact role="group" aria-label="Look of the video">
  {#each LOOKS as option (option.key)}
    <button type="button" aria-pressed={look === option.key} onclick={() => chooseLook(option.key)}>
      <LookPicture look={option.key} /><span>{option.name}</span>
    </button>
  {/each}
</div>
{#if compact}
  <div class="vm-versions" role="group" aria-label="{chosen.name} variations">
    {#each chosen.versions as option, index (option.key)}
      <button type="button" aria-pressed={version === index} onclick={() => (version = index)}>
        <LookPicture {look} version={index} />{option.name}
      </button>
    {/each}
  </div>
{:else}
  <ul class="vm-variations" aria-label="{chosen.name} variations">
    {#each chosen.versions as option, index (option.key)}
      <li><LookPicture {look} version={index} />{option.name}</li>
    {/each}
  </ul>
{/if}

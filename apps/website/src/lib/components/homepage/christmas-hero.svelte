<script lang="ts">
  import { onMount } from 'svelte';
  import { CHRISTMAS_TEAM, startChristmasHero } from './christmas-hero';
  import ChristmasPhoto from './christmas-photo.svelte';

  let world: HTMLDivElement;

  onMount(() => startChristmasHero(world));
</script>

<div class="xm-world" aria-hidden="true" bind:this={world}>
  <div class="xm-dash xm-shell"></div>

  {#each CHRISTMAS_TEAM as person (person.photo)}
    <div class="xm-person" style="left: {person.left}px; top: {person.top}px; width: {person.width}px">
      <ChristmasPhoto photo={person.photo} hat={person.hat} />
    </div>
  {/each}

  <canvas class="xm-back"></canvas>
  <canvas class="xm-front"></canvas>
  <canvas class="xm-half"></canvas>
  <canvas class="xm-half"></canvas>
  <div class="xm-dash xm-fly"></div>
  <canvas class="xm-scraps"></canvas>
</div>

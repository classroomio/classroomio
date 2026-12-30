<script lang="ts">
  import { onMount } from 'svelte';
  import { DEFAULT_LOOK, heroBoard, WALL_BOARDS } from '../boards';
  import type { Look } from '../types';
  import BoardVideo from './board-video.svelte';
  import HeroCtas from './hero-ctas.svelte';
  import LookPicker from './look-picker.svelte';

  let look = $state<Look>(DEFAULT_LOOK);
  let version = $state(0);
  let speaking = $state(false);
  let player = $state<ReturnType<typeof BoardVideo>>();
  let still = $state(true);

  /** Every second board of the wall moves, so the page downloads and decodes half as many clips. */
  function moves(column: number, row: number) {
    return (column + (row % WALL_BOARDS[column].length)) % 2 === 0;
  }

  onMount(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const timer = setTimeout(() => (still = false), 900);

    return () => clearTimeout(timer);
  });
</script>

<section class="vm-hero vm-hero-wall" data-hero aria-labelledby="hero-title">
  <div class="vm-wall" class:still aria-hidden="true" inert>
    {#each WALL_BOARDS as column, index (index)}
      <div class="vm-wall-col" style="--col:{index}">
        {#each [...column, ...column, ...column] as board, row (row)}
          {#if still || !moves(index, row)}
            <img src={board.still} alt="" />
          {:else}
            <BoardVideo {board} bare />
          {/if}
        {/each}
      </div>
    {/each}
  </div>

  <div class="vm-wall-card k-fade" style="--d:0">
    <h1 class="k-title" id="hero-title">
      <span class="ln"><span>Never record</span></span>
      <span class="ln"><span class="tone">course videos again.</span></span>
    </h1>
    <p class="k-sub">Turn your lesson into a video that draws and speaks. To change it, just ask.</p>
    <HeroCtas {speaking} onsound={() => player?.toggleSound()} />
    <BoardVideo bind:this={player} bind:speaking board={heroBoard(look, version)} eager />
    <LookPicker bind:look bind:version compact />
  </div>
  <button type="button" class="btn btn-line vm-wall-pause" onclick={() => (still = !still)}
    >{still ? 'Move the wall' : 'Pause the wall'}</button
  >
</section>

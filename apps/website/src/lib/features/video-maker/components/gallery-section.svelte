<script lang="ts">
  import { DEFAULT_LOOK, sceneBoard } from '../boards';
  import { SCENES } from '../content';
  import type { Look } from '../types';
  import BoardVideo from './board-video.svelte';
  import LookPicker from './look-picker.svelte';

  let look = $state<Look>(DEFAULT_LOOK);
</script>

<section class="vm-sec" id="looks" aria-labelledby="looks-title">
  <div class="vm-center" data-rv>
    <h2 class="h2" id="looks-title">Pick a look. <span class="tone">Every scene follows.</span></h2>
    <p class="sub">
      Video Maker picks how to show each part of your text. You pick how it feels. Each of these seven looks has three
      variations.
    </p>
    <LookPicker bind:look />
  </div>

  <div class="vm-mosaic">
    {#each SCENES as option, index (option.key)}
      <article class="kg-card" data-rv style="--rv:{index % 3}">
        <BoardVideo board={sceneBoard(option.key, look)} />
        <div class="kg-txt">
          <h3>{option.name}</h3>
          <p>{option.use}</p>
        </div>
      </article>
    {/each}
  </div>
</section>

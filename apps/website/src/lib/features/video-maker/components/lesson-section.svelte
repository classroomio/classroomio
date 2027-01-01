<script lang="ts">
  import { LESSON_SAMPLES } from '../content';
  import BoardVideo from './board-video.svelte';

  let picked = $state(0);

  const sample = $derived(LESSON_SAMPLES[picked]);
</script>

<section class="vm-sec" id="lessons" aria-labelledby="lessons-title">
  <div class="vm-center" data-rv>
    <h2 class="h2" id="lessons-title">Your lesson goes in. <span class="tone">A video comes out.</span></h2>
    <p class="sub">
      Product training, how-tos, security, science. The video is made from the words already in your lesson.
    </p>
    <div class="vm-tabs" role="group" aria-label="Pick a lesson">
      {#each LESSON_SAMPLES as option, index (option.key)}
        <button type="button" aria-pressed={picked === index} onclick={() => (picked = index)}>{option.name}</button>
      {/each}
    </div>
  </div>

  <div class="vm-source" data-rv>
    <div class="vm-source-box">
      <div class="vm-source-head"><b>{sample.title}</b><span>Your lesson</span></div>
      {#key sample.key}<p>{sample.text}</p>{/key}
    </div>
    <svg class="vm-source-arrow" viewBox="0 0 120 40" aria-hidden="true"
      ><path d="M4 20 C 40 4, 76 36, 112 20" /><path d="M102 12 L 113 20 L 102 29" /></svg
    >
    {#key sample.key}<BoardVideo board={sample.board} />{/key}
  </div>
</section>

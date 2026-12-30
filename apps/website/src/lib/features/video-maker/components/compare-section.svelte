<script lang="ts">
  import { RELEASE_BOARD } from '../boards';
  import { BY_HAND, WITH_VIDEO_MAKER } from '../content';
  import BoardVideo from './board-video.svelte';
  import StepList from './step-list.svelte';
  import Takes from './takes.svelte';
</script>

<section class="vm-sec" id="compare" aria-labelledby="compare-title">
  <div class="k-head" data-rv>
    <div>
      <span class="k-eyebrow">Why it matters</span>
      <h2 class="h2" id="compare-title">One small change <span class="tone">should not mean recording again.</span></h2>
    </div>
    <p>Your product changes, and a recorded video is out of date. Here you change the line, not the whole recording.</p>
  </div>

  <div class="vm-ways" data-rv>
    <div class="vm-way vm-way-hand">
      <span class="fc-pill orange">Recording by hand</span>
      <Takes />
      <StepList steps={BY_HAND} tone="hand" />
    </div>
    <div class="vm-way">
      <span class="fc-pill">With Video Maker</span>
      <BoardVideo board={RELEASE_BOARD} />
      <StepList steps={WITH_VIDEO_MAKER} tone="maker" />
    </div>
  </div>
</section>

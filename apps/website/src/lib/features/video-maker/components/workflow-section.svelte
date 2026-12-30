<script lang="ts">
  import { WORKFLOW } from '../content';

  let picked = $state(0);
</script>

<section class="vm-band" id="how" aria-labelledby="how-title">
  <div class="vm-sec">
    <div class="vm-center" data-rv>
      <h2 class="h2" id="how-title">From lesson to video <span class="tone">all in one place.</span></h2>
      <p class="sub">It starts where your lesson already lives, and it ends there too.</p>
    </div>

    <div class="vm-flow" data-rv>
      <ol class="vm-flow-steps">
        {#each WORKFLOW as step, index (step.image)}
          <li class:on={picked === index}>
            <button type="button" aria-pressed={picked === index} onclick={() => (picked = index)}>
              <i aria-hidden="true">{index + 1}</i><span><b>{step.title}</b>{step.detail}</span>
            </button>
          </li>
        {/each}
      </ol>
      <div class="vm-window">
        <div class="sv-chrome" aria-hidden="true">
          <span class="dots"><i></i><i></i><i></i></span><span class="sv-url">app.classroomio.com</span>
        </div>
        <div class="vm-window-view">
          {#each WORKFLOW as step, index (step.image)}
            <div class="vm-shot vm-shot-{index}" class:on={picked === index} aria-hidden={picked !== index}>
              <img src="/video-maker/{step.image}.webp" alt={step.alt} loading="lazy" width="1440" height="900" />
              {#if index === 0}<span class="vm-ring" aria-hidden="true"></span>{/if}
            </div>
          {/each}
        </div>
      </div>
    </div>
  </div>
</section>

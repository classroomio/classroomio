<script lang="ts">
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import { EDIT_BOARDS } from '../boards';
  import { EDIT_REQUESTS } from '../content';
  import BoardVideo from './board-video.svelte';

  let picked = $state(0);
  let view = $state<'before' | 'after'>('after');

  const request = $derived(EDIT_REQUESTS[picked]);

  function ask(index: number) {
    picked = index;
    view = 'after';
  }
</script>

<section class="vm-sec vm-assistant" id="assistant" aria-labelledby="assistant-title">
  <div class="k-head" data-rv>
    <div>
      <span class="k-eyebrow">The assistant</span>
      <h2 class="h2" id="assistant-title">Change it <span class="tone">by asking.</span></h2>
    </div>
    <p>Say what you want in your own words. The script, the voice and the picture change together.</p>
  </div>

  <div class="vm-edit" data-rv>
    <div class="vm-chat">
      <p class="vm-chat-head">
        <Sparkles size={16} aria-hidden="true" /><b>Assistant</b><span>Publish your course</span>
      </p>
      <p class="vm-chat-hint" id="ask-hint">Try a request</p>
      <div class="vm-asks" role="group" aria-labelledby="ask-hint">
        {#each EDIT_REQUESTS as option, index (option.key)}
          <button type="button" aria-pressed={picked === index} onclick={() => ask(index)}>{option.ask}</button>
        {/each}
      </div>
      {#key request.key}
        <div class="vm-thread" aria-live="polite">
          <p class="vm-bubble">{request.ask}</p>
          <p class="vm-result">{request.note}</p>
        </div>
      {/key}
    </div>

    <div class="vm-edit-main">
      <div class="vm-edit-board">
        {#key view + request.key}
          <BoardVideo board={view === 'before' ? EDIT_BOARDS.before : request.board} autoplay={false} />
        {/key}
        <div class="vm-switch" role="group" aria-label="Version of the scene">
          <button type="button" aria-pressed={view === 'before'} onclick={() => (view = 'before')}>Before</button>
          <button type="button" aria-pressed={view === 'after'} onclick={() => (view = 'after')}>After</button>
        </div>
      </div>
    </div>
    {#key request.key}
      <ul class="vm-diff" aria-label="Spoken lines">
        {#each request.lines as line, index (index)}
          {#if line.after === line.before}
            <li>{line.before}</li>
          {:else}
            <li class="changed">
              <del>{line.before}</del><ins>{line.after}</ins>
            </li>
          {/if}
        {/each}
      </ul>
    {/key}
  </div>
</section>

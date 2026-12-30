<script lang="ts">
  import { TRY_IT_OUT } from '../content';

  let { speaking, onsound }: { speaking: boolean; onsound: () => void } = $props();
</script>

<div class="k-ctas">
  <a class="btn btn-blue btn-lg" href={TRY_IT_OUT.href}>{TRY_IT_OUT.label}</a>
  <button type="button" class="btn btn-line btn-lg" onclick={onsound}
    >{speaking ? 'Turn the voice off' : 'Hear it speak'}</button
  >
</div>
<p class="vm-credit">
  Your first 2 videos are free, up to about a minute each. More come with the
  <a href="/pricing">Growth plan and higher</a>, using AI credits.
</p>

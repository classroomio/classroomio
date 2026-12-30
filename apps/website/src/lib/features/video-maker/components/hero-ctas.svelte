<script lang="ts">
  let { speaking, onsound }: { speaking: boolean; onsound: () => void } = $props();
</script>

<div class="k-ctas">
  <a class="btn btn-blue btn-lg" href="/signup">Start for free</a>
  <button type="button" class="btn btn-line btn-lg" onclick={onsound}
    >{speaking ? 'Turn the voice off' : 'Hear it speak'}</button
  >
</div>

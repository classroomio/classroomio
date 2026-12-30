<script lang="ts">
  let { steps, tone }: { steps: { title: string; detail: string }[]; tone: 'hand' | 'maker' } = $props();
</script>

<ol class="vm-steps vm-steps-{tone}">
  {#each steps as step, index (step.title)}
    <li>
      <i aria-hidden="true">{index + 1}</i>
      <div>
        <h3>{step.title}</h3>
        <p>{step.detail}</p>
      </div>
    </li>
  {/each}
</ol>

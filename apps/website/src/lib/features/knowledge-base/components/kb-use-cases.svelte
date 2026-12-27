<script lang="ts">
  import { KB_USE_CASES } from '../content';
</script>

<div class="kb-uses">
  {#each KB_USE_CASES as useCase, index}
    <article class="kb-use" data-rv style="--rv:{index % 3}">
      <span class="kb-use-k">{useCase.audience}</span>
      <h3>{useCase.title}</h3>
      <p>{useCase.description}</p>
      <ul aria-label="Example spaces">
        {#each useCase.spaces as space}<li>{space}</li>{/each}
      </ul>
    </article>
  {/each}
</div>

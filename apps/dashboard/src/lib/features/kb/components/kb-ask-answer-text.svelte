<script lang="ts">
  import { splitKbAskAnswer } from '../utils/kb-ask-utils';

  interface Props {
    answer: string;
    sourceCount: number;
    citeClass: string;
    onCite: (sourceIndex: number) => void;
  }

  let { answer, sourceCount, citeClass, onCite }: Props = $props();

  const parts = $derived(splitKbAskAnswer(answer, sourceCount));
</script>

{#each parts as part, partIndex (partIndex)}
  {#if part.kind === 'cite'}
    <button type="button" class={citeClass} onclick={() => onCite(part.number - 1)}>{part.number}</button>
  {:else}
    {part.text}
  {/if}
{/each}

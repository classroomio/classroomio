<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import Minus from '@lucide/svelte/icons/minus';
  import X from '@lucide/svelte/icons/x';
  import { KB_COMPARISON, type KbComparisonRow } from '../content';

  let { rows = KB_COMPARISON, showNotes = true }: { rows?: KbComparisonRow[]; showNotes?: boolean } = $props();

  const LABELS = { yes: 'Yes', no: 'No', partial: 'Some tools', soon: 'Coming soon' } as const;
</script>

{#snippet mark(value: KbComparisonRow['classroomio'])}
  <span class="kb-mark kb-mark-{value}">
    {#if value === 'yes'}<Check size={14} strokeWidth={2.6} />{:else if value === 'no'}<X
        size={14}
        strokeWidth={2.4}
      />{:else if value === 'partial'}<Minus size={14} strokeWidth={2.6} />{/if}
    <span class:kb-sr={value === 'yes' || value === 'no'}>{LABELS[value]}</span>
  </span>
{/snippet}

<div
  class="kb-table"
  class:kb-table-notes={showNotes}
  role="table"
  aria-label="ClassroomIO Knowledge Base compared with a typical help-center tool"
>
  <div class="kb-tr kb-th" role="row">
    <span role="columnheader">Capability</span>
    <span role="columnheader">Typical help-center tool</span>
    <span role="columnheader" class="kb-th-us">ClassroomIO</span>
    {#if showNotes}<span role="columnheader" class="kb-td-note">Why it matters</span>{/if}
  </div>
  {#each rows as row}
    <div class="kb-tr" class:kb-tr-gap={row.classroomio === 'no'} role="row">
      <span role="cell" class="kb-td-cap">{row.capability}</span>
      <span role="cell">{@render mark(row.typical)}</span>
      <span role="cell" class="kb-td-us">{@render mark(row.classroomio)}</span>
      {#if showNotes}<span role="cell" class="kb-td-note">{row.note}</span>{/if}
    </div>
  {/each}
</div>

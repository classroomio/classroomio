<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import * as HoverCard from '@cio/ui/base/hover-card';
  import { cn } from '@cio/ui/tools';
  import { kbLessonReading } from '../../api';
  import { displayKbPageTitle } from '../../utils/kb-page-list-utils';
  import { isKbCitationRead } from '../../utils/kb-lesson-reading-utils';
  import type { LessonKbCitation } from '../../utils/types';
  import LessonKbPageCard from './lesson-kb-page-card.svelte';

  interface Props {
    citation: LessonKbCitation;
  }

  let { citation }: Props = $props();

  const isRead = $derived(isKbCitationRead(citation));
  const isActive = $derived(kbLessonReading.activeCitationId === citation.id);
</script>

<HoverCard.Root openDelay={150}>
  <HoverCard.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        data-testid="lesson-kb-margin-icon"
        aria-label={displayKbPageTitle(citation.kbPageTitle)}
        class={cn(
          'ui:bg-background ui:focus-visible:ring-ring/50 relative grid size-[30px] place-items-center rounded-lg border text-sm shadow-xs outline-none focus-visible:ring-[3px]',
          citation.isRequired && !isRead
            ? 'border-red-400 ring-2 ring-red-50 dark:ring-red-500/10'
            : 'ui:border-border',
          isActive && 'ui:border-primary/40 shadow-sm'
        )}
        onmouseenter={() => (kbLessonReading.activeCitationId = citation.id)}
        onmouseleave={() => (kbLessonReading.activeCitationId = null)}
        onclick={() => kbLessonReading.open(citation.id)}
      >
        <span aria-hidden="true">{citation.kbPageIcon ?? '📄'}</span>
        {#if isRead}
          <span class="absolute -top-1.5 -right-1.5 grid size-[13px] place-items-center rounded-full bg-green-600">
            <CheckIcon size={8} strokeWidth={3.5} class="custom text-white" />
          </span>
        {:else if citation.isRequired}
          <span
            class="absolute -top-1.5 -right-1.5 grid size-[13px] place-items-center rounded-full bg-red-600 text-[9px] font-bold text-white"
            aria-hidden="true">!</span
          >
        {/if}
      </button>
    {/snippet}
  </HoverCard.Trigger>
  <HoverCard.Content side="left" align="start" class="w-[300px] p-0">
    <LessonKbPageCard {citation} class="border-0" />
  </HoverCard.Content>
</HoverCard.Root>

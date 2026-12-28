<script lang="ts">
  import { cn } from '@cio/ui/tools';
  import { kbCitationsApi, kbLessonReading } from '../../api';
  import { displayKbPageTitle } from '../../utils/kb-page-list-utils';
  import { isKbCitationRead } from '../../utils/kb-lesson-reading-utils';

  interface Props {
    citationId: string;
  }

  let { citationId }: Props = $props();

  const citation = $derived(kbCitationsApi.lessonCitations?.citations.find((item) => item.id === citationId) ?? null);
  const isActive = $derived(kbLessonReading.activeCitationId === citationId);
  const isRequiredUnread = $derived(Boolean(citation?.isRequired && !isKbCitationRead(citation)));
</script>

{#if citation}
  <button
    type="button"
    contenteditable="false"
    data-testid="lesson-kb-heading-chip"
    class={cn(
      'ui:bg-muted ui:text-muted-foreground ui:focus-visible:ring-ring/50 ml-1.5 inline-flex h-[19px] max-w-[11rem] items-center gap-1 rounded-full border px-1.5 align-[3px] text-[11px] leading-none font-medium tracking-normal outline-none focus-visible:ring-[3px]',
      isRequiredUnread ? 'border-red-200 dark:border-red-500/40' : 'ui:border-border',
      isActive && 'ui:bg-primary/10 ui:text-primary ui:border-primary/30'
    )}
    onmouseenter={() => (kbLessonReading.activeCitationId = citationId)}
    onmouseleave={() => (kbLessonReading.activeCitationId = null)}
    onclick={() => kbLessonReading.open(citationId)}
  >
    <span aria-hidden="true">{citation.kbPageIcon ?? '📄'}</span>
    <span class="truncate">{displayKbPageTitle(citation.kbPageTitle)}</span>
  </button>
{/if}

<script lang="ts">
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { kbCitationsApi } from '../api';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';

  interface Props {
    courseId: string;
    lessonId: string;
  }

  let { courseId, lessonId }: Props = $props();

  const outdated = $derived(
    kbCitationsApi.lessonCitationsLessonId === lessonId
      ? (kbCitationsApi.lessonCitations?.citations ?? []).filter((citation) => citation.isOutdated)
      : []
  );

  $effect(() => {
    if (courseId && lessonId && kbCitationsApi.lessonCitationsLessonId !== lessonId) {
      void kbCitationsApi.loadLessonCitations(courseId, lessonId);
    }
  });
</script>

{#each outdated as citation (citation.id)}
  <div
    class="mb-4 flex gap-2.5 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
    role="status"
    data-testid="lesson-kb-review-notice"
  >
    <TriangleAlertIcon size={16} class="custom mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
    <div class="min-w-0 flex-1">
      <p>
        {$t('kb.lessons.lesson_notice', {
          title: displayKbPageTitle(citation.kbPageTitle),
          count: citation.changedBlockCount
        })}
      </p>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="outline"
          class="h-7 bg-white px-2.5 text-[13px] dark:bg-transparent"
          href={resolve(`${$currentOrgPath}/kb/${citation.kbPageId}`, {})}
        >
          {$t('kb.lessons.open_page')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          class="h-7 px-2.5 text-[13px]"
          onclick={() => kbCitationsApi.markReviewed(courseId, lessonId, citation.id)}
        >
          {$t('kb.lessons.mark_reviewed')}
        </Button>
      </div>
    </div>
  </div>
{/each}

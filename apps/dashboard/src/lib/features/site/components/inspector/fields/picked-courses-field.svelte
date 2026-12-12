<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { Search } from '@cio/ui/custom/search';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import XIcon from '@lucide/svelte/icons/x';
  import { SITE_PICKED_ITEMS_MAX } from '@cio/utils/validation/site';

  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import SortableList from '../controls/sortable-list.svelte';

  interface Props {
    blockId: string;
  }

  let { blockId }: Props = $props();

  const session = getSiteEditorContext();

  let searchQuery = $state('');

  const pickedIds = $derived(session.store?.blockItems[blockId] ?? []);
  const pickedCourses = $derived(
    pickedIds.map((id) => ({ id, title: session.courses.find((course) => course.id === id)?.title ?? id }))
  );
  const isFull = $derived(pickedIds.length >= SITE_PICKED_ITEMS_MAX);
  const searchResults = $derived.by(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return session.courses.filter(
      (course) => !pickedIds.includes(course.id) && course.title.toLowerCase().includes(normalizedQuery)
    );
  });

  async function savePicked(courseIds: string[]) {
    const saved = await session.store?.setBlockItems(blockId, courseIds);

    if (saved === false) snackbar.error('site.inspector.course_query.picked_save_failed');
  }
</script>

<Field.Field>
  <Field.Label>{$t('site.inspector.course_query.picked_label')}</Field.Label>

  {#if pickedCourses.length === 0}
    <p class="ui:text-muted-foreground text-sm">{$t('site.inspector.course_query.picked_empty')}</p>
  {:else}
    <SortableList items={pickedCourses} onreorder={(reordered) => savePicked(reordered.map((course) => course.id))}>
      {#snippet row(course)}
        <div class="flex items-center justify-between gap-2">
          <span class="truncate text-sm">{course.title}</span>
          <Button
            variant="secondary"
            size="icon-xs"
            aria-label={$t('site.inspector.remove')}
            title={$t('site.inspector.remove')}
            onclick={() => savePicked(pickedIds.filter((id) => id !== course.id))}
          >
            <XIcon />
          </Button>
        </div>
      {/snippet}
    </SortableList>
  {/if}

  <Search class="max-w-full" placeholder={$t('site.inspector.course_query.picked_search')} bind:value={searchQuery} />

  <div class="flex max-h-48 flex-col gap-1 overflow-y-auto">
    {#each searchResults as course (course.id)}
      <button
        type="button"
        class="ui:hover:bg-muted flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start text-sm disabled:opacity-50"
        disabled={isFull}
        onclick={() => savePicked([...pickedIds, course.id])}
      >
        <span class="truncate">{course.title}</span>
        <PlusIcon class="size-4 shrink-0" />
      </button>
    {:else}
      <p class="ui:text-muted-foreground px-2 text-sm">{$t('site.inspector.course_query.picked_no_results')}</p>
    {/each}
  </div>
</Field.Field>

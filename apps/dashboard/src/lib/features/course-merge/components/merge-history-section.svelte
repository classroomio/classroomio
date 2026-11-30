<script lang="ts">
  import { onDestroy } from 'svelte';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Item from '@cio/ui/base/item';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { SettingsCard } from '$features/ui';
  import { snackbar } from '$features/ui/snackbar/store';
  import { courseApi } from '$features/course/api';
  import { profile } from '$lib/utils/store/user';
  import { isOrgAdmin } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { courseMergeApi } from '../api';
  import { daysUntil } from '../utils/merge-utils';
  import type { CourseMergeHistoryEntry } from '../utils/types';

  interface Props {
    courseId: string;
  }

  let { courseId }: Props = $props();

  const UNDOABLE_STATUSES = ['COMPLETED', 'FAILED'];

  let loadedCourseId = '';
  let undoTarget = $state<CourseMergeHistoryEntry | null>(null);
  let undoingId = $state('');

  const history = $derived(courseMergeApi.history);
  const preview = $derived(courseMergeApi.revertPreview);

  $effect(() => {
    if (!$isOrgAdmin || !courseId || courseId === loadedCourseId) return;

    loadedCourseId = courseId;
    void courseMergeApi.loadHistory(courseId);
  });

  $effect(() => {
    const merge = courseMergeApi.merge;
    if (!undoingId || !merge || merge.id !== undoingId || merge.status === 'REVERTING') return;

    finishUndo(merge.status === 'REVERTED');
  });

  onDestroy(() => courseMergeApi.stopFollowing());

  function canUndo(entry: CourseMergeHistoryEntry) {
    return (
      entry.primaryCourseId === courseId && UNDOABLE_STATUSES.includes(entry.status) && daysUntil(entry.undoUntil) > 0
    );
  }

  function otherCourseTitles(entry: CourseMergeHistoryEntry) {
    return [entry.primaryCourse, ...entry.copyCourses]
      .filter((course) => course.id !== courseId)
      .map((course) => course.title)
      .join(', ');
  }

  function openUndo(entry: CourseMergeHistoryEntry) {
    undoTarget = entry;
    void courseMergeApi.loadRevertPreview(entry.id);
  }

  function handleOpenChange(isOpen: boolean) {
    if (isOpen || undoingId) return;

    undoTarget = null;
  }

  async function confirmUndo() {
    if (!undoTarget) return;

    const mergeId = undoTarget.id;
    undoingId = mergeId;
    const started = await courseMergeApi.revert(mergeId);
    if (!started) undoingId = '';
  }

  function finishUndo(succeeded: boolean) {
    undoingId = '';
    undoTarget = null;
    void courseMergeApi.loadHistory(courseId);
    if (!succeeded) {
      snackbar.error('course.merge.history.undo_failed');
      return;
    }

    snackbar.success('course.merge.history.undone');
    const profileId = $profile?.id;
    if (profileId) void courseApi.refreshCourse(courseId, profileId);
  }
</script>

{#if $isOrgAdmin && (history === null || history.length > 0)}
  <SettingsCard
    id="merge-history"
    title={$t('course.merge.history.title')}
    description={$t('course.merge.history.description')}
  >
    {#if history === null}
      <Skeleton class="h-14 w-full" />
    {:else}
      <Item.Group class="gap-2">
        {#each history as entry (entry.id)}
          {@const daysLeft = daysUntil(entry.undoUntil)}
          <Item.Root variant="outline" size="sm">
            <Item.Content>
              <Item.Title>
                {$t('course.merge.history.row', {
                  count: entry.copyCourses.length + 1,
                  name: entry.createdByName ?? ''
                })}
                <Badge variant="secondary">{$t(`course.merge.history.status.${entry.status}`)}</Badge>
              </Item.Title>
              <Item.Description>
                {new Date(entry.createdAt).toLocaleDateString()} ·
                {otherCourseTitles(entry)}
                {#if canUndo(entry)}
                  · {$t('course.merge.history.days_left', { count: daysLeft })}
                {/if}
              </Item.Description>
            </Item.Content>
            {#if canUndo(entry)}
              <Item.Actions>
                <Button variant="outline" size="sm" onclick={() => openUndo(entry)} testId="course-merge-undo">
                  {$t('course.merge.history.undo')}
                </Button>
              </Item.Actions>
            {/if}
          </Item.Root>
        {/each}
      </Item.Group>
    {/if}
  </SettingsCard>
{/if}

<Dialog.Root open={undoTarget !== null} onOpenChange={handleOpenChange}>
  <Dialog.Content class="max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('course.merge.history.undo_title')}</Dialog.Title>
      <Dialog.Description>
        {$t('course.merge.history.undo_description', { count: undoTarget?.copyCourses.length ?? 0 })}
      </Dialog.Description>
    </Dialog.Header>

    {#if !preview}
      <Skeleton class="h-4 w-3/4" />
    {:else if preview.restoredItems.length > 0}
      <p class="ui:text-muted-foreground text-sm">
        {$t('course.merge.history.undo_restored_items', { count: preview.restoredItems.length })}
      </p>
    {/if}

    {#if courseMergeApi.error}
      <p class="ui:text-destructive text-sm">{courseMergeApi.error}</p>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" size="sm" disabled={Boolean(undoingId)} onclick={() => (undoTarget = null)}>
        {$t('course.merge.actions.cancel')}
      </Button>
      <Button size="sm" onclick={confirmUndo} disabled={!preview} loading={Boolean(undoingId)}>
        {undoingId ? $t('course.merge.history.undoing') : $t('course.merge.history.undo_confirm')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

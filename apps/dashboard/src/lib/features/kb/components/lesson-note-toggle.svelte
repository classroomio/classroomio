<script lang="ts">
  import NotebookPenIcon from '@lucide/svelte/icons/notebook-pen';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { isLessonNotePanelOpen, openLessonNotePanel } from '../utils/open-lesson-note';

  interface Props {
    courseId: string;
    lessonId: string;
    /** `icon` fits the mobile bottom nav; `label` fits the lesson header. */
    variant?: 'label' | 'icon';
  }

  let { courseId, lessonId, variant = 'label' }: Props = $props();

  const isOpen = $derived(isLessonNotePanelOpen());
  const label = $derived(isOpen ? $t('kb.take_note.close') : $t('kb.take_note.open'));
</script>

{#if variant === 'icon'}
  <Button
    type="button"
    variant="secondary"
    size="icon-sm"
    testId="lesson-note-toggle-mobile"
    aria-label={label}
    aria-pressed={isOpen}
    onclick={() => openLessonNotePanel({ courseId, lessonId })}
  >
    <NotebookPenIcon size={16} />
  </Button>
{:else}
  <Button
    type="button"
    size="sm"
    variant="secondary"
    testId="lesson-note-toggle"
    aria-pressed={isOpen}
    onclick={() => openLessonNotePanel({ courseId, lessonId })}
  >
    <NotebookPenIcon size={14} />
    <span class="text-xs">{label}</span>
  </Button>
{/if}

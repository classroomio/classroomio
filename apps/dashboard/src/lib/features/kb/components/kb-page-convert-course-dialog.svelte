<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Input } from '@cio/ui/base/input';
  import { Label } from '@cio/ui/base/label';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi } from '../api';
  import { blockTypeLabelKey } from '$features/block/utils/block-labels';
  import {
    buildKbPageCourseStructure,
    kbPageCourseStructureSummary,
    type KbPageCourseLessonDraft,
    type KbPageCourseSourceBlock,
    type KbPageCourseStructureDraft
  } from '../utils/kb-page-course-structure';

  interface Props {
    kbPageId: string;
    kbPageTitle: string;
    blocks: KbPageCourseSourceBlock[];
    convertedCourseId?: string | null;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    onConverted?: (courseId: string) => void;
  }

  let {
    kbPageId,
    kbPageTitle,
    blocks,
    convertedCourseId = null,
    open = $bindable(false),
    onOpenChange,
    onConverted
  }: Props = $props();

  let useSections = $state(true);
  let useTableOfContents = $state(true);
  let structure = $state<KbPageCourseStructureDraft | null>(null);
  let isConverting = $state(false);

  const summary = $derived(structure ? kbPageCourseStructureSummary(structure) : null);
  const hasLessons = $derived((summary?.lessonCount ?? 0) > 0);
  const alreadyConverted = $derived(Boolean(convertedCourseId));

  function rebuildStructure() {
    structure = buildKbPageCourseStructure({
      kbPageTitle,
      blocks,
      useSections,
      useTableOfContents
    });
  }

  async function openCourse(courseId: string) {
    open = false;
    onOpenChange?.(false);
    await goto(resolve(`/courses/${courseId}`, {}));
  }

  async function handleCreateCourse() {
    if (!structure || !hasLessons) {
      snackbar.error('kb.convert_course.empty_error');
      return;
    }

    isConverting = true;

    const result = await kbApi.convertToCourse(kbPageId, {
      courseTitle: structure.courseTitle,
      sections: structure.sections.map((section) => ({
        title: section.title,
        lessons: section.lessons.map((lesson) => ({ title: lesson.title, parts: lesson.parts }))
      })),
      unsectionedLessons: structure.unsectionedLessons.map((lesson) => ({ title: lesson.title, parts: lesson.parts }))
    });

    isConverting = false;

    if (!result) {
      snackbar.error('kb.convert_course.error');
      return;
    }

    onConverted?.(result.courseId);
    snackbar.success('kb.convert_course.success');
    await openCourse(result.courseId);
  }

  $effect(() => {
    if (!open || alreadyConverted) {
      return;
    }

    useSections;
    useTableOfContents;
    kbPageTitle;
    blocks;
    rebuildStructure();
  });
</script>

{#snippet lessonPreview(lesson: KbPageCourseLessonDraft)}
  <p class="ui:text-muted-foreground text-xs leading-relaxed">
    {lesson.previewText || (lesson.blockTypes.length === 0 ? $t('kb.list.no_content') : '')}
  </p>
  {#if lesson.blockTypes.length > 0}
    <p class="ui:text-muted-foreground mt-1 text-xs">
      {$t('kb.convert_course.copies_blocks', {
        blocks: lesson.blockTypes.map((type) => $t(blockTypeLabelKey(type))).join(', ')
      })}
    </p>
  {/if}
{/snippet}

<Dialog.Root bind:open {onOpenChange}>
  <Dialog.Content class="max-h-[85vh] max-w-2xl overflow-y-auto">
    <Dialog.Header>
      <Dialog.Title>{$t('kb.convert_course.title')}</Dialog.Title>
      <Dialog.Description>
        {alreadyConverted ? $t('kb.convert_course.already_converted_description') : $t('kb.convert_course.description')}
      </Dialog.Description>
    </Dialog.Header>

    {#if alreadyConverted && convertedCourseId}
      <div class="ui:bg-muted/30 space-y-3 rounded-lg border p-4">
        <p class="text-sm">{$t('kb.convert_course.already_converted_body')}</p>
        <Button onclick={() => openCourse(convertedCourseId)}>
          <ExternalLinkIcon size={16} />
          {$t('kb.convert_course.open_course')}
        </Button>
      </div>
    {:else if structure}
      <div class="space-y-4 py-2">
        <div class="space-y-2">
          <Label for="course-title">{$t('kb.convert_course.course_title')}</Label>
          <Input id="course-title" bind:value={structure.courseTitle} />
        </div>

        <div class="space-y-3 rounded-lg border p-3">
          <div class="flex items-start gap-3">
            <Checkbox id="use-sections" bind:checked={useSections} />
            <div>
              <Label for="use-sections">{$t('kb.convert_course.use_sections')}</Label>
              <p class="ui:text-muted-foreground text-sm">{$t('kb.convert_course.use_sections_hint')}</p>
            </div>
          </div>

          <div class="flex items-start gap-3">
            <Checkbox id="use-toc" bind:checked={useTableOfContents} />
            <div>
              <Label for="use-toc">{$t('kb.convert_course.use_toc')}</Label>
              <p class="ui:text-muted-foreground text-sm">{$t('kb.convert_course.use_toc_hint')}</p>
            </div>
          </div>
        </div>

        {#if summary}
          <p class="ui:text-muted-foreground text-sm">
            {$t('kb.convert_course.summary', {
              sections: summary.sectionCount,
              lessons: summary.lessonCount
            })}
          </p>
        {/if}

        {#if !hasLessons}
          <p class="ui:text-destructive text-sm">{$t('kb.convert_course.empty_error')}</p>
        {/if}

        <div class="space-y-3">
          {#each structure.sections as section (section.id)}
            <div class="rounded-lg border p-3">
              <Input bind:value={section.title} class="mb-3 font-medium" />
              <div class="space-y-2">
                {#each section.lessons as lesson (lesson.id)}
                  <div class="ui:bg-muted/30 rounded-md p-2">
                    <Input bind:value={lesson.title} class="mb-2" />
                    {@render lessonPreview(lesson)}
                  </div>
                {/each}
              </div>
            </div>
          {/each}

          {#each structure.unsectionedLessons as lesson (lesson.id)}
            <div class="ui:bg-muted/30 rounded-lg border p-3">
              <Input bind:value={lesson.title} class="mb-2" />
              {@render lessonPreview(lesson)}
            </div>
          {/each}
        </div>
      </div>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (open = false)}>{$t('kb.share.cancel')}</Button>
      {#if !alreadyConverted}
        <Button size="sm" onclick={handleCreateCourse} loading={isConverting} disabled={!hasLessons}>
          <BookOpenIcon size={16} />
          {$t('kb.convert_course.create')}
        </Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

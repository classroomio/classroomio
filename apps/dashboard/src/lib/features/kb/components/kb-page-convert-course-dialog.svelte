<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import { Label } from '@cio/ui/base/label';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi } from '../api';
  import { blockTypeLabelKey } from '$features/block/utils/block-labels';
  import KbSourceGlyph from './sources/kb-source-glyph.svelte';
  import { kbSourceProviderName } from '../utils/kb-source-utils';
  import type { KbPageCourseOutlineSource, KbSourceProvider } from '../utils/types';
  import {
    buildKbPageCourseStructure,
    kbPageCourseStructureSummary,
    type KbPageCourseLessonDraft,
    type KbPageCourseSourceBlock,
    type KbPageCourseStructureDraft
  } from '../utils/kb-page-course-structure';
  import {
    buildKbPageCourseOutline,
    kbPageCourseOutlineHasBlankTitle,
    kbPageCourseOutlineSummary,
    kbPageCourseOutlineToPayload,
    kbPageCourseSectionTitleKey,
    type KbPageCourseOutlineLesson,
    type KbPageCourseOutlineSection
  } from '../utils/kb-page-course-outline';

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
  let courseTitle = $state('');
  let outlineSource = $state<KbPageCourseOutlineSource | null>(null);
  let isLoadingOutline = $state(false);
  let outlineLoadFailed = $state(false);
  let outlineRequestId = 0;
  let excludedKeys = $state<string[]>([]);
  let titles = $state<Record<string, string>>({});
  let isConverting = $state(false);

  const alreadyConverted = $derived(Boolean(convertedCourseId));
  const outline = $derived(
    outlineSource
      ? buildKbPageCourseOutline({
          root: outlineSource.root,
          pages: outlineSource.pages,
          excludedKeys: new Set(excludedKeys),
          titles,
          overviewTitle: $t('kb.convert_course.overview_lesson')
        })
      : null
  );
  const summary = $derived(
    outline ? kbPageCourseOutlineSummary(outline) : structure ? kbPageCourseStructureSummary(structure) : null
  );
  const hasLessons = $derived((summary?.lessonCount ?? 0) > 0);
  const hasBlankTitle = $derived(!courseTitle.trim() || (outline ? kbPageCourseOutlineHasBlankTitle(outline) : false));
  const isReady = $derived(!isLoadingOutline && !outlineLoadFailed && (outline !== null || structure !== null));

  function rebuildStructure() {
    structure = buildKbPageCourseStructure({ kbPageTitle, blocks, useSections, useTableOfContents });
  }

  async function loadOutlineSource() {
    outlineRequestId += 1;
    const requestId = outlineRequestId;
    isLoadingOutline = true;
    outlineLoadFailed = false;

    const source = await kbApi.getCourseOutlineSource(kbPageId);
    if (requestId !== outlineRequestId) return;

    outlineSource = source;
    outlineLoadFailed = source === null;
    isLoadingOutline = false;
  }

  function resetDialog() {
    courseTitle = kbPageTitle.trim();
    excludedKeys = [];
    titles = {};
    outlineSource = null;
    loadOutlineSource();
  }

  function setIncluded(key: string, included: boolean) {
    excludedKeys = included ? excludedKeys.filter((excluded) => excluded !== key) : [...excludedKeys, key];
  }

  function setTitle(key: string, title: string) {
    titles = { ...titles, [key]: title };
  }

  function blockSummary(lesson: KbPageCourseOutlineLesson) {
    const types = [...new Set(lesson.blockTypes)];

    return types.map((type) => $t(blockTypeLabelKey(type))).join(', ');
  }

  async function openCourse(courseId: string) {
    open = false;
    onOpenChange?.(false);
    await goto(resolve(`/courses/${courseId}`, {}));
  }

  function buildPayload() {
    if (outline) {
      return kbPageCourseOutlineToPayload(outline, courseTitle.trim());
    }

    if (!structure) return null;

    const toLessonPayload = (lesson: KbPageCourseLessonDraft) => ({ title: lesson.title, parts: lesson.parts });
    const sections = structure.sections.map((section) => {
      const lessons = section.lessons.map(toLessonPayload);

      return { title: section.title, lessons };
    });
    const unsectionedLessons = structure.unsectionedLessons.map(toLessonPayload);

    return { courseTitle: courseTitle.trim(), sections, unsectionedLessons };
  }

  async function handleCreateCourse() {
    const payload = buildPayload();

    if (!payload || !hasLessons) {
      snackbar.error('kb.convert_course.empty_error');
      return;
    }

    isConverting = true;
    const result = await kbApi.convertToCourse(kbPageId, payload);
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

    kbPageId;
    untrack(resetDialog);
  });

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

{#snippet pageIcon(icon: string | null)}
  <span class="flex w-4 shrink-0 justify-center text-sm leading-none">
    {#if icon}
      {icon}
    {:else}
      <FileTextIcon size={14} />
    {/if}
  </span>
{/snippet}

{#snippet outlineLesson(lesson: KbPageCourseOutlineLesson, sectionIncluded: boolean)}
  {@const isEmpty = !lesson.hasContent}
  {@const checkboxId = `convert-lesson-${lesson.key}`}
  <li
    class="flex items-start gap-2 py-1"
    class:opacity-50={!lesson.included}
    style:padding-left={`${lesson.depth * 1.25}rem`}
    data-testid="convert-course-lesson"
  >
    <Checkbox
      id={checkboxId}
      class="mt-2"
      checked={lesson.controlsBranch ? lesson.selected : lesson.included}
      disabled={!sectionIncluded || (isEmpty && !lesson.controlsBranch)}
      onCheckedChange={(checked) => setIncluded(lesson.key, checked === true)}
      aria-label={lesson.title}
    />
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-1.5">
        {@render pageIcon(lesson.icon)}
        <Input
          class="h-8 text-sm"
          value={lesson.title}
          disabled={!lesson.included}
          oninput={(event) => setTitle(lesson.key, event.currentTarget.value)}
        />
      </div>
      <p class="ui:text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 pl-5.5 text-xs">
        {#if isEmpty}
          {$t('kb.convert_course.empty_page')}
        {:else}
          {$t('kb.convert_course.copies_page_blocks', { blocks: blockSummary(lesson) })}
        {/if}
        {#if lesson.syncedFrom}
          <span class="inline-flex items-center gap-1">
            <KbSourceGlyph provider={lesson.syncedFrom as KbSourceProvider} size="sm" />
            {$t('kb.sources.synced.chip', {
              provider: kbSourceProviderName(lesson.syncedFrom as KbSourceProvider)
            })}
          </span>
        {/if}
      </p>
    </div>
  </li>
{/snippet}

{#snippet outlineSection(section: KbPageCourseOutlineSection)}
  {@const sectionPageIncluded = section.kbPageId ? !excludedKeys.includes(section.kbPageId) : true}
  {@const includedLessonCount = section.lessons.filter((lesson) => lesson.included).length}
  <div class="rounded-lg border p-2" data-testid="convert-course-section">
    <div class="flex items-center gap-2" class:opacity-50={!section.included}>
      {#if section.kbPageId}
        <Checkbox
          checked={sectionPageIncluded}
          onCheckedChange={(checked) => setIncluded(section.kbPageId!, checked === true)}
          aria-label={section.title}
        />
      {/if}
      <Input
        class="h-8 text-sm font-medium"
        value={section.title}
        disabled={!section.included}
        oninput={(event) => setTitle(kbPageCourseSectionTitleKey(section.key), event.currentTarget.value)}
      />
      <span class="ui:text-muted-foreground shrink-0 text-xs">
        {$t('kb.convert_course.lesson_count', { count: includedLessonCount })}
      </span>
    </div>
    <ul class="mt-1 pl-6">
      {#each section.lessons as lesson (lesson.key)}
        {@render outlineLesson(lesson, sectionPageIncluded)}
      {/each}
    </ul>
  </div>
{/snippet}

<Dialog.Root bind:open {onOpenChange}>
  <Dialog.Content class="max-h-[85vh] max-w-2xl overflow-y-auto" data-testid="kb-page-convert-course-dialog">
    <Dialog.Header>
      <Dialog.Title>{$t('kb.convert_course.title')}</Dialog.Title>
      <Dialog.Description>
        {#if alreadyConverted}
          {$t('kb.convert_course.already_converted_description')}
        {:else if outline}
          {$t('kb.convert_course.tree_description')}
        {:else}
          {$t('kb.convert_course.description')}
        {/if}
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
    {:else if outlineLoadFailed}
      <div class="space-y-3 py-2">
        <p class="ui:text-destructive text-sm">{$t('kb.convert_course.outline_error')}</p>
        <Button variant="outline" size="sm" onclick={loadOutlineSource}>{$t('kb.convert_course.retry')}</Button>
      </div>
    {:else if !isReady}
      <div class="space-y-3 py-2">
        <Skeleton class="h-9 w-full" />
        <Skeleton class="h-24 w-full" />
        <Skeleton class="h-24 w-full" />
      </div>
    {:else}
      <Field.Group class="gap-4 py-1">
        <Field.Field>
          <Field.Label for="course-title">{$t('kb.convert_course.course_title')}</Field.Label>
          <Input id="course-title" bind:value={courseTitle} />
        </Field.Field>

        {#if !outline && structure}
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
        {/if}

        {#if summary}
          <p class="ui:text-muted-foreground text-sm" data-testid="convert-course-summary">
            {$t('kb.convert_course.summary', { sections: summary.sectionCount, lessons: summary.lessonCount })}
          </p>
        {/if}

        {#if !hasLessons}
          <p class="ui:text-destructive text-sm">{$t('kb.convert_course.empty_error')}</p>
        {/if}

        {#if outline}
          <div class="space-y-2">
            {#each outline.sections as section (section.key)}
              {@render outlineSection(section)}
            {/each}
          </div>
        {:else if structure}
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
        {/if}
      </Field.Group>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (open = false)}>{$t('kb.share.cancel')}</Button>
      {#if !alreadyConverted}
        <Button
          size="sm"
          onclick={handleCreateCourse}
          loading={isConverting}
          disabled={!isReady || !hasLessons || hasBlankTitle}
        >
          <BookOpenIcon size={16} />
          {$t('kb.convert_course.create')}
        </Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

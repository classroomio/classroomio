<script lang="ts">
  import * as Select from '@cio/ui/base/select';
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';

  const session = getSiteEditorContext();

  const options = $derived(session.previewCourseOptions);
  const selected = $derived(options.find((course) => course.slug === session.previewCourseSlug));
</script>

<div class="flex items-center gap-2" data-testid="site-course-preview-picker">
  <span class="ui:text-muted-foreground hidden text-xs xl:inline">{$t('site.editor.course_preview.label')}</span>
  {#if options.length === 0}
    <span class="ui:text-muted-foreground text-xs">{$t('site.editor.course_preview.empty')}</span>
  {:else}
    <Select.Root
      type="single"
      value={session.previewCourseSlug ?? ''}
      onValueChange={(slug) => slug && session.selectPreviewCourse(slug)}
    >
      <Select.Trigger class="w-56" size="sm" aria-label={$t('site.editor.course_preview.label')}>
        <BookOpenIcon class="size-4 shrink-0" />
        <span class="truncate">{selected?.title ?? $t('site.editor.course_preview.placeholder')}</span>
      </Select.Trigger>
      <Select.Content>
        {#each options as course (course.id)}
          <Select.Item value={course.slug}>{course.title}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  {/if}
</div>

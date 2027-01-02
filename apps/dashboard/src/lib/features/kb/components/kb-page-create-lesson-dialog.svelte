<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import * as Select from '@cio/ui/base/select';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { coursesApi } from '$features/course/api';
  import { canReuseList, type ListScope } from '$lib/utils/functions/list-scope';
  import { currentOrg } from '$lib/utils/store/org';
  import { kbCitationsApi } from '../api';

  interface Props {
    kbPageId: string;
    kbPageTitle: string;
    open?: boolean;
  }

  let { kbPageId, kbPageTitle, open = $bindable(false) }: Props = $props();

  const NO_SECTION = '';

  let courseId = $state('');
  let sectionId = $state(NO_SECTION);
  let title = $state('');
  let isLoadingCourses = $state(false);
  let isCreating = $state(false);

  const orgCourseScope = $derived<ListScope>({ orgId: $currentOrg.id, query: '' });
  const courses = $derived(coursesApi.orgCourses);
  const selectedCourse = $derived(courses.find((course) => course.id === courseId));
  const sections = $derived(courseId ? kbCitationsApi.targetCourseSections : []);
  const selectedSection = $derived(sections.find((section) => section.id === sectionId));
  const canCreate = $derived(Boolean(courseId && title.trim()) && !isCreating);

  async function loadCourses() {
    if (canReuseList(coursesApi.orgCoursesScope, orgCourseScope, coursesApi.orgCourses.length)) return;

    isLoadingCourses = true;
    await coursesApi.getOrgCourses();
    isLoadingCourses = false;
  }

  function handleCourseChange(value: string) {
    courseId = value;
    sectionId = NO_SECTION;
    if (value) void kbCitationsApi.loadTargetCourseSections(value);
  }

  async function handleCreate() {
    if (!canCreate) return;

    isCreating = true;
    const created = await kbCitationsApi.createLessonFromPage(kbPageId, {
      courseId,
      sectionId: sectionId || null,
      title: title.trim()
    });
    isCreating = false;

    if (!created) {
      snackbar.error('kb.lessons.create_error');
      return;
    }

    open = false;
    snackbar.success('kb.lessons.create_success');
    await goto(resolve(`/courses/${created.courseId}/lessons/${created.lessonId}?mode=edit`, {}));
  }

  $effect(() => {
    if (!open) return;

    title = kbPageTitle;
    void loadCourses();
  });
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-w-md" data-testid="kb-page-create-lesson-dialog">
    <Dialog.Header>
      <Dialog.Title>{$t('kb.lessons.create_title')}</Dialog.Title>
      <Dialog.Description>{$t('kb.lessons.create_description')}</Dialog.Description>
    </Dialog.Header>

    <Field.Group class="gap-4 py-1">
      <Field.Field>
        <Field.Label>{$t('kb.lessons.course')}</Field.Label>
        <Select.Root type="single" value={courseId} onValueChange={handleCourseChange}>
          <Select.Trigger class="h-9 w-full max-w-none" disabled={isLoadingCourses}>
            <span class="truncate">
              {selectedCourse?.title ??
                (isLoadingCourses ? $t('kb.lessons.loading_courses') : $t('kb.lessons.pick_course'))}
            </span>
          </Select.Trigger>
          <Select.Content class="max-h-72">
            {#each courses as course (course.id)}
              <Select.Item value={course.id} label={course.title}>{course.title}</Select.Item>
            {:else}
              <p class="ui:text-muted-foreground px-2 py-1.5 text-sm">{$t('kb.lessons.no_courses')}</p>
            {/each}
          </Select.Content>
        </Select.Root>
      </Field.Field>

      {#if sections.length > 0}
        <Field.Field>
          <Field.Label>{$t('kb.lessons.section')}</Field.Label>
          <Select.Root type="single" bind:value={sectionId}>
            <Select.Trigger class="h-9 w-full max-w-none">
              <span class="truncate">{selectedSection?.title || $t('kb.lessons.last_section')}</span>
            </Select.Trigger>
            <Select.Content class="max-h-72">
              <Select.Item value={NO_SECTION} label={$t('kb.lessons.last_section')}>
                {$t('kb.lessons.last_section')}
              </Select.Item>
              {#each sections as section (section.id)}
                <Select.Item value={section.id} label={section.title}>{section.title}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        </Field.Field>
      {/if}

      <Field.Field>
        <Field.Label for="kb-lesson-title">{$t('kb.lessons.lesson_title')}</Field.Label>
        <Input id="kb-lesson-title" bind:value={title} />
        <Field.Description>{$t('kb.lessons.create_hint')}</Field.Description>
      </Field.Field>
    </Field.Group>

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (open = false)}>{$t('kb.share.cancel')}</Button>
      <Button size="sm" onclick={handleCreate} loading={isCreating} disabled={!canCreate}>
        <BookOpenIcon size={16} />
        {$t('kb.lessons.create_button')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<script lang="ts">
  import { preventDefault } from '$lib/utils/functions/svelte';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { copyCourseModal } from '$features/course/utils/store';
  import { courseCloneApi, courseCohortsApi } from '$features/course/api';
  import { t } from '$lib/utils/functions/translations';
  import RunNewCohortForm from './run-new-cohort-form.svelte';

  type Choice = 'duplicate' | 'run_cohort' | null;

  let choice = $state<Choice>(null);
  let loadedCourseId = '';

  const courseId = $derived($copyCourseModal.id);
  const links = $derived(courseCohortsApi.courseId === courseId ? courseCohortsApi.links : null);
  const cohortNames = $derived((links ?? []).map((link) => link.cohortName).join(', '));
  const showChoice = $derived(choice === null && (links?.length ?? 0) > 0);

  $effect(() => {
    if (!$copyCourseModal.open || !courseId || courseId === loadedCourseId) return;

    loadedCourseId = courseId;
    void courseCohortsApi.load(courseId);
  });

  // Sync loading state with modal store
  $effect(() => {
    $copyCourseModal.isSaving = courseCloneApi.isLoading;
  });

  async function createCourse() {
    if ($copyCourseModal.isSaving || courseCloneApi.isLoading) return;

    await courseCloneApi.clone($copyCourseModal.id, $copyCourseModal.title, $copyCourseModal.description);
  }

  function handleOpenChange(isOpen: boolean) {
    $copyCourseModal.open = isOpen;

    if (!isOpen) {
      choice = null;
      loadedCourseId = '';
    }
  }
</script>

<Dialog.Root open={$copyCourseModal.open} onOpenChange={handleOpenChange}>
  <Dialog.Content class={choice === 'run_cohort' ? 'w-[28rem]' : 'w-96'}>
    {#if links === null}
      <div class="space-y-3 py-2" aria-busy="true">
        <Skeleton class="h-5 w-40" />
        <Skeleton class="h-9 w-full" />
        <Skeleton class="h-20 w-full" />
      </div>
    {:else if showChoice}
      <Dialog.Header>
        <Dialog.Title>{$t('courses.copy_course.cohort_choice.title')}</Dialog.Title>
        <Dialog.Description>
          {$t('courses.copy_course.cohort_choice.description', {
            course: $copyCourseModal.title,
            cohorts: cohortNames
          })}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Footer>
        <Button
          variant="outline"
          size="sm"
          onclick={() => (choice = 'duplicate')}
          testId="copy-course-duplicate-anyway"
        >
          {$t('courses.copy_course.cohort_choice.duplicate')}
        </Button>
        <Button size="sm" onclick={() => (choice = 'run_cohort')} testId="copy-course-run-cohort">
          {$t('courses.copy_course.cohort_choice.run_cohort')}
        </Button>
      </Dialog.Footer>
    {:else if choice === 'run_cohort'}
      <RunNewCohortForm
        {courseId}
        courseTitle={$copyCourseModal.title}
        links={links ?? []}
        onBack={() => (choice = null)}
        onDone={() => handleOpenChange(false)}
      />
    {:else}
      <Dialog.Header>
        <Dialog.Title>{$t('courses.copy_course.title')}</Dialog.Title>
      </Dialog.Header>
      <form onsubmit={preventDefault(createCourse)}>
        <InputField
          label={$t('courses.copy_course.course_name_label')}
          bind:value={$copyCourseModal.title}
          autoFocus={true}
          placeholder={$t('courses.copy_course.course_name_placeholder')}
          className="mb-4"
          isRequired={true}
          autoComplete={false}
          errorMessage={courseCloneApi.errors.title}
          onInput={() => courseCloneApi.clearError('title')}
        />

        <TextareaField
          label={$t('courses.copy_course.course_description_label')}
          bind:value={$copyCourseModal.description}
          placeholder={$t('courses.copy_course.course_description_placeholder')}
          className="mb-4"
          rows={4}
          errorMessage={courseCloneApi.errors.description}
          oninput={() => courseCloneApi.clearError('description')}
        />

        {#if courseCloneApi.errors.general}
          <div class="mb-4 text-sm text-red-600">{courseCloneApi.errors.general}</div>
        {/if}

        <div class="mt-5 flex flex-row-reverse items-center">
          <Button type="submit" loading={$copyCourseModal.isSaving}>
            {$t('courses.copy_course.create_button')}
          </Button>
        </div>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>

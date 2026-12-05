<script lang="ts">
  import { goto } from '$app/navigation';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { DEFAULT_COURSE_BANNER_IMAGE } from '@cio/ui';
  import { SafeHtmlContent } from '@cio/ui/custom/safe-html-content';
  import HTMLRender from '$features/ui/html-render.svelte';
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import XIcon from '@lucide/svelte/icons/x';
  import { t } from '$lib/utils/functions/translations';
  import { calcCourseCost, isCourseFree } from '$lib/utils/functions/course';
  import { isSelfEnrollmentAllowed } from '@cio/utils/functions';
  import getCurrencyFormatter from '$lib/utils/functions/getCurrencyFormatter';
  import { isSingleActivityCourse } from '$features/course/utils/course-format';
  import pluralize from 'pluralize';

  export interface CoursePreviewCourse {
    id: string;
    title: string;
    description?: string | null;
    bannerImage?: string | null;
    slug?: string | null;
    lessonCount?: number | null;
    exerciseCount?: number | null;
    cost?: number | null;
    currency?: string | null;
    metadata?: CourseMetadata | null;
    type?: string | null;
  }

  interface Props {
    course: CoursePreviewCourse;
    open: boolean;
  }

  let { course, open = $bindable(false) }: Props = $props();

  type CourseMetadata = {
    allowSelfEnrollment?: boolean;
    allowNewStudent?: boolean;
    discount?: number;
    showDiscount?: boolean;
    requirements?: string;
  };

  const metadata = $derived(course.metadata as CourseMetadata | null);
  const calculatedCost = $derived(calcCourseCost(course));
  const isFree = $derived(isCourseFree(calculatedCost));
  const selfEnrollmentAllowed = $derived(isSelfEnrollmentAllowed(metadata));
  const requirements = $derived(metadata?.requirements?.trim() || null);
  const formatter = $derived(getCurrencyFormatter(course.currency ?? 'USD'));

  const isSingleActivity = $derived(isSingleActivityCourse(course));
  const scormModuleCount = $derived.by(() => {
    const c = course as { moduleCount?: number; totalModules?: number };
    if (typeof c.moduleCount === 'number') return c.moduleCount;
    if (typeof c.totalModules === 'number') return c.totalModules;
    return null;
  });

  function handleJoinCourse() {
    if (!course.slug) return;

    if (isFree) {
      goto(`/course/${course.slug}/enroll`);
    } else {
      goto(`/course/${course.slug}`);
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0" showCloseButton={false}>
    <div class="relative shrink-0 overflow-hidden">
      <img
        src={course.bannerImage || DEFAULT_COURSE_BANNER_IMAGE}
        alt={course.title}
        class="aspect-video w-full object-cover"
      />
      <Dialog.Close
        class="ui:bg-secondary ui:text-secondary-foreground ui:hover:bg-secondary/80 absolute top-3 right-3 inline-flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors"
      >
        <XIcon class="size-4" />
        <span class="sr-only">Close</span>
      </Dialog.Close>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto px-6 py-4">
      <h2 class="text-xl font-semibold tracking-tight">{course.title}</h2>

      {#if course.description}
        <p class="ui:text-muted-foreground mt-2 text-sm leading-relaxed">{course.description}</p>
      {/if}

      <div class="ui:text-muted-foreground mt-4 flex items-center gap-4 text-sm">
        {#if isSingleActivity}
          <span class="flex items-center gap-1.5">
            <BookOpenIcon class="size-4" />
            {#if scormModuleCount !== null}
              {$t('courses.course_card.scorm_modules', { count: scormModuleCount })}
            {:else}
              {$t('courses.course_card.scorm_course')}
            {/if}
          </span>
        {:else}
          <span class="flex items-center gap-1.5">
            <BookOpenIcon class="size-4" />
            {course.lessonCount ?? 0}
            {$t('courses.course_card.lessons_number')}
          </span>
          <span>
            {pluralize($t('courses.course_card.exercise'), course.exerciseCount ?? 0, true)}
          </span>
          {#if ('activityCount' in course ? (course.activityCount ?? 0) : 0) > 0}
            <span>
              {$t('courses.course_card.activities_count', {
                count: 'activityCount' in course ? (course.activityCount ?? 0) : 0
              })}
            </span>
          {/if}
        {/if}
      </div>

      {#if requirements}
        <div class="mt-4">
          <h3 class="text-sm font-semibold">{$t('course.navItem.landing_page.requirement')}</h3>
          <HTMLRender className="text-sm mt-1" disableMaxWidth={true}>
            <SafeHtmlContent content={requirements} />
          </HTMLRender>
        </div>
      {/if}
    </div>

    <Dialog.Footer class="flex shrink-0 flex-row items-center justify-between border-t px-6 py-4 sm:justify-between">
      <div>
        {#if selfEnrollmentAllowed}
          <p class="text-lg font-bold">
            {formatter.format(calculatedCost)}
            {#if isFree}
              <span class="text-sm font-normal">
                ({$t('course.navItem.landing_page.pricing_section.free')})
              </span>
            {/if}
          </p>
          {#if metadata?.showDiscount && !isFree}
            <p class="ui:text-muted-foreground text-sm line-through">
              {formatter.format(course.cost ?? 0)}
            </p>
          {/if}
        {:else}
          <p class="ui:text-muted-foreground text-sm">
            {$t('course.navItem.landing_page.pricing_section.not_accepting')}
          </p>
        {/if}
      </div>

      <Button onclick={handleJoinCourse} disabled={!selfEnrollmentAllowed}>
        {isFree
          ? $t('course.navItem.landing_page.pricing_section.enroll')
          : $t('course.navItem.landing_page.pricing_section.buy')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

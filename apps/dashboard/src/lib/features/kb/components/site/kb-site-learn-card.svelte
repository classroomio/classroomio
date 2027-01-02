<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import { t } from '$lib/utils/functions/translations';
  import type { PublicKbRelatedCourse } from '../../utils/types';

  type Props = {
    course: PublicKbRelatedCourse;
  };

  let { course }: Props = $props();
</script>

<div
  class="mt-8 flex items-center gap-3 rounded-lg border border-[var(--landing-border)] bg-[var(--landing-card-soft)] px-4 py-3"
>
  <span
    class="flex size-9 shrink-0 items-center justify-center rounded-md border border-[var(--landing-border)] bg-[var(--landing-card)]"
  >
    <BookOpenIcon class="custom size-4 text-[var(--landing-fg-muted)]" />
  </span>
  <div class="min-w-0 flex-1">
    <p class="text-sm font-semibold">{$t('kb.site.learn.title')}</p>
    <p class="truncate text-xs text-[var(--landing-fg-muted)]">
      {$t('kb.site.learn.course', { title: course.title, count: course.lessonCount })}
    </p>
  </div>
  <a
    href={`/course/${course.slug}`}
    class="inline-flex h-8 shrink-0 items-center rounded-md border border-[var(--landing-border)] bg-[var(--landing-card)] px-3 text-[13px] font-medium hover:bg-[var(--landing-card-soft)]"
  >
    {$t('kb.site.learn.start')}
  </a>
</div>

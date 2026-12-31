<script lang="ts">
  import { CoachMark } from '@cio/ui/custom/coach-mark';
  import { QUESTION_TIME_COACH_MARK_KEY } from '$features/course/utils/question-time-utils';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    class?: string;
    arrowClass?: string;
    testId?: string;
  }

  let { class: className, arrowClass, testId }: Props = $props();
</script>

<CoachMark
  title={$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.time_coach_title')}
  description={$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.time_coach_description')}
  dismissLabel={$t('video_guide.dismiss')}
  storageKey={QUESTION_TIME_COACH_MARK_KEY}
  class={className}
  {arrowClass}
  {testId}
/>

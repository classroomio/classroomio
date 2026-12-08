<script lang="ts">
  import * as Tabs from '@cio/ui/base/tabs';
  import { t } from '$lib/utils/functions/translations';
  import type { OrderView } from '$features/course/utils/presented-order-utils';

  interface Props {
    value?: OrderView;
    showLabel?: boolean;
  }

  let { value = $bindable('authored'), showLabel = false }: Props = $props();
</script>

<div class="flex flex-col items-start gap-1.5">
  {#if showLabel}
    <p class="text-sm font-semibold text-gray-500 dark:text-white">
      {$t('course.navItem.lessons.exercises.all_exercises.order_view_label')}:
    </p>
  {/if}
  <Tabs.Root bind:value>
    <Tabs.List aria-label={$t('course.navItem.lessons.exercises.all_exercises.order_view_label')}>
      <Tabs.Trigger value="authored">
        {showLabel
          ? $t('course.navItem.lessons.exercises.all_exercises.order_view_authored_short')
          : $t('course.navItem.lessons.exercises.all_exercises.order_view_authored')}
      </Tabs.Trigger>
      <Tabs.Trigger value="seen">
        {showLabel
          ? $t('course.navItem.lessons.exercises.all_exercises.order_view_seen_short')
          : $t('course.navItem.lessons.exercises.all_exercises.order_view_seen')}
      </Tabs.Trigger>
    </Tabs.List>
  </Tabs.Root>
</div>

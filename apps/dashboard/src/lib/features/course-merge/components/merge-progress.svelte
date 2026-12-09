<script lang="ts">
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import { prefersReducedMotion } from 'svelte/motion';
  import CheckIcon from '@lucide/svelte/icons/check';
  import CircleIcon from '@lucide/svelte/icons/circle';
  import LoaderIcon from '@lucide/svelte/icons/loader-circle';
  import * as Alert from '@cio/ui/base/alert';
  import * as Item from '@cio/ui/base/item';
  import { t } from '$lib/utils/functions/translations';
  import type { CourseMergeStatus } from '../utils/types';

  interface Props {
    merge: CourseMergeStatus;
    primaryTitle: string;
    copyTitles: Record<string, string>;
  }

  let { merge, primaryTitle, copyTitles }: Props = $props();

  const STEPS = ['matching', 'enrollments', 'activity', 'schedules', 'archive'] as const;

  const copiesDone = $derived(merge.progress?.copiesDone ?? 0);
  const remainingCopies = $derived(merge.copyCourseIds.slice(copiesDone));
  const isFinished = $derived(merge.status === 'COMPLETED');
  const currentIndex = $derived.by(() => {
    if (isFinished) return STEPS.length;

    const step = merge.progress?.currentStep;
    return step ? STEPS.indexOf(step) : 0;
  });
  const motion = $derived(prefersReducedMotion.current ? 0 : 1);
</script>

<div class="flex flex-col gap-6">
  <h2 class="text-lg font-semibold">{$t('course.merge.progress.title')}</h2>

  <div class="flex flex-col gap-2">
    <Item.Root variant="outline" class="ui:border-primary">
      <Item.Content>
        <Item.Title>{primaryTitle}</Item.Title>
        <Item.Description>
          {$t('course.merge.progress.copies', { done: copiesDone, total: merge.copyCourseIds.length })}
        </Item.Description>
      </Item.Content>
    </Item.Root>
    {#each remainingCopies as copyId (copyId)}
      <div animate:flip={{ duration: 300 * motion }} out:fly={{ y: -24, duration: 300 * motion }} class="pl-6">
        <Item.Root variant="outline" size="sm">
          <Item.Content>
            <Item.Title>{copyTitles[copyId] ?? ''}</Item.Title>
          </Item.Content>
        </Item.Root>
      </div>
    {/each}
  </div>

  <ul class="flex flex-col gap-2">
    {#each STEPS as step, index (step)}
      <li class="flex items-center gap-3 text-sm">
        {#if index < currentIndex}
          <CheckIcon size={16} class="ui:text-primary" />
        {:else if index === currentIndex && merge.status === 'RUNNING'}
          <LoaderIcon size={16} class="animate-spin" />
        {:else}
          <CircleIcon size={16} class="ui:text-muted-foreground" />
        {/if}
        <span class={index <= currentIndex ? '' : 'ui:text-muted-foreground'}>
          {$t(`course.merge.progress.steps.${step}`)}
        </span>
        {#if merge.progress?.counts?.[step]}
          <span class="ui:text-muted-foreground tabular-nums">{merge.progress.counts[step]}</span>
        {/if}
      </li>
    {/each}
  </ul>

  {#if merge.status === 'FAILED'}
    <Alert.Root variant="destructive">
      <Alert.Title>{$t('course.merge.progress.failed')}</Alert.Title>
      <Alert.Description>{$t('course.merge.progress.failed_hint')}</Alert.Description>
    </Alert.Root>
  {/if}
</div>

<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import LockIcon from '@lucide/svelte/icons/lock';
  import PauseIcon from '@lucide/svelte/icons/pause';
  import { PathIcon } from '@cio/ui/custom/moving-icons';
  import { t } from '$lib/utils/functions/translations';
  import { learnerPathStore } from '../api/learning-path.svelte';
  import { getDueLabel, getRequirementLabel } from '../utils/learner-path-display';
  import type { CourseInPathNode } from './types';

  interface Props {
    pathName: string;
    pathHref: string;
    nodes: CourseInPathNode[];
    currentPosition?: number;
    onClick?: () => void;
  }

  let { pathName, pathHref, nodes, currentPosition, onClick }: Props = $props();

  const currentIndex = $derived(
    currentPosition != null ? currentPosition - 1 : nodes.findIndex((node) => node.state === 'IN_PROGRESS')
  );
  const safeCurrentIndex = $derived(currentIndex >= 0 ? currentIndex : nodes.length - 1);

  const context = $derived(learnerPathStore.pathContext);
  const isPaused = $derived(context?.isPaused ?? false);
  const requirementLabel = $derived(context ? getRequirementLabel(context.current.requirement) : null);
  const dueLabel = $derived(context ? getDueLabel(context.current.dueAt, context.current.isComplete) : null);
  const requirementText = $derived(
    requirementLabel && !context?.current.isComplete ? $t(requirementLabel.key, requirementLabel.params) : ''
  );

  const positionLabel = $derived(
    $t('learningPath.ribbon.course_n_of_total', {
      position: String(safeCurrentIndex + 1),
      total: String(nodes.length)
    })
  );

  function dotClass(node: CourseInPathNode, index: number) {
    if (index === safeCurrentIndex) return 'ui:bg-primary ui:border-primary ui:text-primary-foreground';
    if (node.state === 'COMPLETED') return 'ui:bg-emerald-500 ui:border-emerald-500 ui:text-white';
    return 'ui:bg-muted ui:text-muted-foreground ui:border-border';
  }
</script>

<div
  class="ui:bg-primary/10 ui:border-primary/25 ui:hover:border-primary/50 ui:max-w-full hidden min-w-9 items-center gap-2 overflow-hidden rounded-full border px-2.5 py-1 transition-colors md:inline-flex"
>
  <a
    href={pathHref}
    onclick={onClick}
    title={`${pathName} — ${$t('learningPath.ribbon.view_path')}`}
    class="ui:text-primary inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold tracking-[0.06em] whitespace-nowrap uppercase"
  >
    <PathIcon size={14} strokeWidth={2.2} />
    <span class="hidden lg:inline">{$t('learningPath.ribbon.path_label')}</span>
  </a>

  {#if isPaused}
    <span
      class="ui:text-muted-foreground inline-flex shrink-0 items-center gap-1 text-[11px] font-medium"
      title={$t('learningPath.learner.paused.description')}
    >
      <PauseIcon class="size-3" />
      {$t('learningPath.learner.paused.badge')}
    </span>
  {/if}

  <div class="ui:overflow-hidden flex min-w-0 items-center">
    {#each nodes as node, index (index)}
      {#if index > 0}
        <span
          class="h-0.5 w-[18px] shrink-0 rounded-full {nodes[index - 1].state === 'COMPLETED'
            ? 'ui:bg-emerald-500'
            : 'ui:bg-border'}"
        ></span>
      {/if}

      {#if node.state === 'LOCKED'}
        <span
          class="flex size-[20px] shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold {dotClass(
            node,
            index
          )}"
          title={node.title}
        >
          <LockIcon class="custom size-2.5" />
        </span>
      {:else}
        <a
          href={node.href}
          class="ui:hover:border-primary flex size-[20px] shrink-0 cursor-pointer items-center justify-center rounded-full border text-[10px] font-semibold transition-colors {dotClass(
            node,
            index
          )}"
          title={node.title}
          aria-label={node.title}
        >
          {#if index === safeCurrentIndex}
            {index + 1}
          {:else if node.state === 'COMPLETED'}
            <CheckIcon class="custom size-2.5" strokeWidth={3} />
          {:else}
            {index + 1}
          {/if}
        </a>
      {/if}
    {/each}

    <a
      href={pathHref}
      title={requirementText || undefined}
      class="tnum ui:text-foreground ui:min-w-0 ml-2 truncate text-[11px] font-medium whitespace-nowrap"
    >
      {positionLabel}
    </a>
  </div>

  {#if dueLabel}
    <span
      class="shrink-0 text-[11px] font-medium whitespace-nowrap {dueLabel.tone === 'overdue'
        ? 'ui:text-destructive'
        : dueLabel.tone === 'due_soon'
          ? 'text-amber-700 dark:text-amber-400'
          : 'ui:text-muted-foreground'}"
    >
      {$t(dueLabel.key, dueLabel.params)}
    </span>
  {/if}
</div>

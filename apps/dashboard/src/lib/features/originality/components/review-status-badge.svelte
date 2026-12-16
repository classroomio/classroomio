<script lang="ts">
  import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
  import CircleDotIcon from '@lucide/svelte/icons/circle-dot';
  import MessageCircleWarningIcon from '@lucide/svelte/icons/message-circle-warning';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    status: string;
    class?: string;
  }

  let { status, class: className = '' }: Props = $props();
</script>

{#if status === 'no_concern'}
  <span class="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 {className}">
    <CircleCheckIcon class="size-3.5" />
    {$t('originality.review.status.no_concern')}
  </span>
{:else if status === 'needs_follow_up'}
  <span class="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300 {className}">
    <CircleDotIcon class="size-3.5" />
    {$t('originality.review.status.needs_follow_up')}
  </span>
{:else if status === 'confirmed_concern'}
  <span class="inline-flex items-center gap-1 text-xs font-medium text-rose-700 dark:text-rose-300 {className}">
    <MessageCircleWarningIcon class="size-3.5" />
    {$t('originality.review.status.confirmed_concern')}
  </span>
{:else}
  <span class="ui:text-muted-foreground inline-flex items-center gap-1 text-xs {className}">
    {$t('originality.review.status.unreviewed')}
  </span>
{/if}

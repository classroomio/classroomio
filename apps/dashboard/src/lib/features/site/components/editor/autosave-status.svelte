<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import CloudOffIcon from '@lucide/svelte/icons/cloud-off';
  import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import { t } from '$lib/utils/functions/translations';
  import type { SiteAutosaveStatus } from '../../utils/types';

  interface Props {
    status: SiteAutosaveStatus;
    errorMessage?: string | null;
  }

  let { status, errorMessage = null }: Props = $props();
</script>

<div
  class="ui:text-muted-foreground flex items-center gap-1.5 text-sm"
  class:ui:text-destructive={status === 'error' || status === 'conflict'}
  role="status"
  aria-live="polite"
  data-testid="site-autosave-status"
>
  {#if status === 'saving'}
    <LoaderCircleIcon class="size-4 animate-spin" />
    <span>{$t('site.editor.status.saving')}</span>
  {:else if status === 'offline'}
    <CloudOffIcon class="size-4" />
    <span>{$t('site.editor.status.offline')}</span>
  {:else if status === 'conflict'}
    <TriangleAlertIcon class="size-4" />
    <span>{$t('site.editor.status.conflict')}</span>
  {:else if status === 'error'}
    <TriangleAlertIcon class="size-4" />
    <span title={errorMessage ?? undefined}>{$t('site.editor.status.error')}</span>
  {:else}
    <CheckIcon class="size-4" />
    <span>{$t('site.editor.status.saved')}</span>
  {/if}
</div>

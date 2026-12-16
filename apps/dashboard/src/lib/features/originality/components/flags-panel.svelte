<script lang="ts">
  import { Switch } from '@cio/ui/base/switch';
  import { Label } from '@cio/ui/base/label';
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import { t } from '$lib/utils/functions/translations';
  import { FLAG_KINDS, type FlagKind } from '../utils/report-utils';

  interface Props {
    counts: Record<FlagKind, number>;
    visibleFlags: FlagKind[];
    onToggle: (kind: FlagKind, visible: boolean) => void;
  }

  let { counts, visibleFlags, onToggle }: Props = $props();

  const total = $derived(FLAG_KINDS.reduce((sum, kind) => sum + counts[kind], 0));
</script>

{#if total === 0}
  <div class="ui:text-muted-foreground flex items-center gap-2 text-sm">
    <ShieldCheckIcon class="size-4 text-emerald-600" />
    {$t('originality.report.flags.none')}
  </div>
{:else}
  <div class="flex flex-col gap-3">
    <p class="ui:text-muted-foreground text-xs">{$t('originality.report.flags.note')}</p>
    {#each FLAG_KINDS as kind (kind)}
      {#if counts[kind] > 0}
        <div class="flex items-start gap-3">
          <Switch
            id="originality-flag-{kind}"
            checked={visibleFlags.includes(kind)}
            onCheckedChange={(checked) => onToggle(kind, checked)}
            aria-label={$t('originality.report.flags.show_in_text')}
          />
          <Label for="originality-flag-{kind}" class="flex min-w-0 flex-1 flex-col items-stretch gap-0.5 font-normal">
            <span class="flex items-center justify-between gap-2 text-sm font-medium">
              {$t(`originality.report.flags.${kind}.title`)}
              <span
                class="rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-700 tabular-nums dark:bg-rose-950 dark:text-rose-200"
              >
                {counts[kind]}
              </span>
            </span>
            <span class="ui:text-muted-foreground text-xs">{$t(`originality.report.flags.${kind}.description`)}</span>
          </Label>
        </div>
      {/if}
    {/each}
  </div>
{/if}

<script lang="ts">
  import type { Snippet } from 'svelte';
  import * as Field from '@cio/ui/base/field';
  import { Button } from '@cio/ui/base/button';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import type { TSiteBreakpoint } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';

  interface Props {
    label: string;
    breakpoint: TSiteBreakpoint;
    isOverridden: boolean;
    onreset: () => void;
    children: Snippet;
  }

  let { label, breakpoint, isOverridden, onreset, children }: Props = $props();

  const breakpointLabel = $derived($t(`site.inspector.breakpoint.${breakpoint}`));
</script>

<Field.Field>
  <div class="flex items-center justify-between gap-2">
    <Field.Label class="items-center">
      {label}
      {#if isOverridden}
        <span
          class="ui:bg-primary inline-block size-1.5 rounded-full"
          title={$t('site.inspector.breakpoint.overridden', { breakpoint: breakpointLabel })}
        ></span>
      {/if}
    </Field.Label>

    {#if isOverridden}
      <Button
        variant="secondary"
        size="icon-xs"
        aria-label={$t('site.inspector.breakpoint.reset', { breakpoint: breakpointLabel })}
        title={$t('site.inspector.breakpoint.reset', { breakpoint: breakpointLabel })}
        onclick={onreset}
      >
        <RotateCcwIcon />
      </Button>
    {/if}
  </div>

  {@render children()}
</Field.Field>

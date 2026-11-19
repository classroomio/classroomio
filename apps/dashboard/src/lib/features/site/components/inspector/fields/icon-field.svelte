<script lang="ts">
  import * as Popover from '@cio/ui/base/popover';
  import { Button } from '@cio/ui/base/button';
  import { SITE_ICON_NAMES, SiteIcon } from '@cio/ui/custom/site-builder';

  import { t } from '$lib/utils/functions/translations';

  interface Props {
    value?: string;
    onchange: (icon: string) => void;
  }

  let { value, onchange }: Props = $props();

  let isOpen = $state(false);

  function select(icon: string) {
    onchange(icon);
    isOpen = false;
  }
</script>

<Popover.Root bind:open={isOpen}>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button {...props} variant="outline" class="w-full justify-start">
        <SiteIcon name={value} class="size-4" />
        <span class="truncate">{value ?? $t('site.inspector.icon.choose')}</span>
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content class="w-64">
    <div class="grid grid-cols-6 gap-1">
      {#each SITE_ICON_NAMES as icon (icon)}
        <button
          type="button"
          class="ui:hover:bg-muted flex size-9 items-center justify-center rounded-md border {icon === value
            ? 'ui:border-primary ui:bg-primary/10'
            : 'border-transparent'}"
          title={icon}
          aria-label={icon}
          onclick={() => select(icon)}
        >
          <SiteIcon name={icon} class="size-4" />
        </button>
      {/each}
    </div>
  </Popover.Content>
</Popover.Root>

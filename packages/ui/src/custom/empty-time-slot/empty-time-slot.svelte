<script lang="ts">
  import TimerIcon from '@lucide/svelte/icons/timer';
  import { Tooltip, Provider, Trigger, Content } from '../../base/tooltip';
  import { cn } from '../../tools';

  interface Props {
    /** Why the time is missing. Shown in the tooltip and read by screen readers. */
    hint: string;
    class?: string;
    testId?: string;
  }

  let { hint, class: className, testId }: Props = $props();

  let open = $state(false);
</script>

<Provider delayDuration={150}>
  <Tooltip bind:open disableCloseOnTriggerClick>
    <Trigger
      type="button"
      aria-label={hint}
      data-testid={testId}
      onclick={() => (open = true)}
      class={cn(
        'ui:relative ui:inline-grid ui:h-6.5 ui:w-11.5 ui:shrink-0 ui:cursor-help ui:place-items-center ui:rounded-md ui:border ui:border-dashed ui:border-muted-foreground/60 ui:text-muted-foreground ui:transition-colors ui:after:absolute ui:after:-inset-2 ui:hover:border-foreground ui:hover:text-foreground ui:focus-visible:border-foreground ui:focus-visible:text-foreground ui:focus-visible:ring-2 ui:focus-visible:ring-ring ui:focus-visible:outline-none',
        className
      )}
    >
      <TimerIcon class="ui:size-3.5" aria-hidden="true" />
    </Trigger>
    <Content class="ui:max-w-64" collisionPadding={12}>
      <p>{hint}</p>
    </Content>
  </Tooltip>
</Provider>

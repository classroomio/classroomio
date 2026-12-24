<script lang="ts">
  import type { Snippet } from 'svelte';

  import * as Dialog from '../../base/dialog';
  import { cn } from '../../tools';

  interface Props {
    open?: boolean;
    title: string;
    /** Shown under the title. Use it when the dialog holds one kind, in place of a `MediaPanelHeader`. */
    subtitle?: string;
    /** Read by screen readers only; ignored when `subtitle` is given. */
    description?: string;
    /** Wider, for a `ListPanel` with a sidebar. Both sizes have a fixed height that the content can fill. */
    wide?: boolean;
    /** Keeps the dialog open while work in it would be lost. */
    locked?: boolean;
    class?: string;
    testId?: string;
    onOpenChange?: (open: boolean) => void;
    children: Snippet;
  }

  let {
    open = $bindable(false),
    title,
    subtitle,
    description,
    wide = false,
    locked = false,
    class: className = '',
    testId,
    onOpenChange,
    children
  }: Props = $props();

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && locked) return;

    open = nextOpen;
    onOpenChange?.(nextOpen);
  }

  function preventWhileLocked(event: Event) {
    if (locked) event.preventDefault();
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content
    data-slot="media-modal"
    data-testid={testId}
    showCloseButton={!locked}
    onEscapeKeydown={preventWhileLocked}
    onInteractOutside={preventWhileLocked}
    onCloseAutoFocus={preventWhileLocked}
    class={cn(
      'ui:flex ui:w-[calc(100%-2rem)] ui:flex-col ui:overflow-hidden',
      wide ? 'ui:h-[min(90vh,46rem)] ui:max-w-5xl!' : 'ui:h-[min(90vh,42rem)] ui:max-w-3xl!',
      className
    )}
  >
    <Dialog.Header>
      <Dialog.Title class="ui:text-xl">{title}</Dialog.Title>
      {#if subtitle}
        <Dialog.Description>{subtitle}</Dialog.Description>
      {:else if description}
        <Dialog.Description class="ui:sr-only">{description}</Dialog.Description>
      {/if}
    </Dialog.Header>

    <div class={cn('ui:flex ui:min-h-0 ui:flex-1 ui:flex-col ui:overflow-y-auto', wide && 'ui:md:overflow-hidden')}>
      {@render children()}
    </div>
  </Dialog.Content>
</Dialog.Root>

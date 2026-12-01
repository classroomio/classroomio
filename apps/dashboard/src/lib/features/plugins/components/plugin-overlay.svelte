<script lang="ts">
  import type { Snippet } from 'svelte';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Sheet from '@cio/ui/base/sheet';

  interface Props {
    open: boolean;
    kind: 'modal' | 'drawer';
    title: string;
    modalSize?: 'sm' | 'md' | 'lg' | 'xl';
    drawerSide?: 'left' | 'right';
    onOpenChange: (open: boolean) => void;
    children: Snippet;
  }

  let { open, kind, title, modalSize = 'md', drawerSide = 'right', onOpenChange, children }: Props = $props();

  const MODAL_SIZE_CLASS: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
    sm: 'ui:sm:max-w-md ui:md:max-w-md ui:md:min-w-0',
    md: 'ui:sm:max-w-xl ui:md:max-w-xl',
    lg: 'ui:sm:max-w-3xl ui:md:max-w-3xl',
    xl: 'ui:sm:max-w-5xl ui:md:max-w-5xl'
  };
</script>

{#if kind === 'modal'}
  <Dialog.Root {open} {onOpenChange}>
    <Dialog.Content class={MODAL_SIZE_CLASS[modalSize]}>
      <Dialog.Header>
        <Dialog.Title>{title}</Dialog.Title>
      </Dialog.Header>
      <div class="max-h-[80vh] overflow-y-auto">
        {@render children()}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{:else}
  <Sheet.Root {open} {onOpenChange}>
    <Sheet.Content side={drawerSide} class="ui:sm:max-w-lg flex h-full flex-col">
      <Sheet.Header>
        <Sheet.Title>{title}</Sheet.Title>
      </Sheet.Header>
      <div class="min-h-0 flex-1 overflow-y-auto">
        {@render children()}
      </div>
    </Sheet.Content>
  </Sheet.Root>
{/if}

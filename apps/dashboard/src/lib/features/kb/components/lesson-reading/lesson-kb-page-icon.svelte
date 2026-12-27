<script lang="ts">
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import { cn } from '@cio/ui/tools';

  interface Props {
    icon: string | null;
    class?: string;
  }

  let { icon, class: className = '' }: Props = $props();
</script>

<span
  class={cn(
    'ui:bg-background inline-grid size-6 shrink-0 place-items-center rounded-md text-[13px] leading-none shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.1)]',
    className
  )}
  aria-hidden="true"
>
  {#if icon}
    {icon}
  {:else}
    <FileTextIcon size={13} />
  {/if}
</span>

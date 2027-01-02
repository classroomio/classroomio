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
    'ui:bg-background ui:border-border inline-grid size-6 shrink-0 place-items-center rounded-md border text-[13px] leading-none',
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

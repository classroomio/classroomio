<script lang="ts">
  import { cn } from '../../../tools';

  let { message, class: className = '' }: { message: string; class?: string } = $props();
</script>

<div
  class={cn(
    'ui:flex ui:min-h-24 ui:items-center ui:justify-center ui:border ui:border-dashed ui:border-[var(--landing-border)] ui:px-6 ui:py-8 ui:text-center ui:text-sm ui:text-[var(--landing-fg-muted)] ui:rounded-[var(--landing-radius-card)]',
    className
  )}
>
  {message}
</div>

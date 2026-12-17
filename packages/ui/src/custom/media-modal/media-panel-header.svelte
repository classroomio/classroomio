<script lang="ts">
  import { cn } from '../../tools';

  interface Props {
    title: string;
    subtitle?: string;
    class?: string;
  }

  let { title, subtitle, class: className = '' }: Props = $props();
</script>

<div data-slot="media-panel-header" class={cn('ui:min-w-0', className)}>
  <h3 class="ui:text-lg ui:font-semibold">{title}</h3>
  {#if subtitle}
    <p class="ui:text-muted-foreground ui:text-sm">{subtitle}</p>
  {/if}
</div>

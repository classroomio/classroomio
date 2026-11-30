<script lang="ts">
  import { cn } from '../../tools';

  interface Props {
    /** Number of steps done or in progress, from 1 to `total`. */
    current: number;
    total: number;
    /** Left label, such as "Step 1 of 4". */
    stepText: string;
    /** Right label: the current step's name. */
    label: string;
    class?: string;
  }

  let { current, total, stepText, label, class: className = '' }: Props = $props();

  const segments = $derived(Array.from({ length: total }, (_, index) => index));
</script>

<div class={cn('ui:flex ui:w-full ui:flex-col ui:gap-3', className)}>
  <div
    class="ui:flex ui:items-center ui:justify-between ui:text-[11px] ui:font-semibold ui:tracking-[0.14em] ui:uppercase"
  >
    <span class="ui:text-muted-foreground">{stepText}</span>
    <span class="ui:text-primary">{label}</span>
  </div>

  <div class="ui:flex ui:gap-1.5">
    {#each segments as segment (segment)}
      <span class={cn('ui:h-1 ui:flex-1 ui:rounded-full', segment < current ? 'ui:bg-primary' : 'ui:bg-muted')}></span>
    {/each}
  </div>
</div>

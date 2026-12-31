<script lang="ts" module>
  export type LandingCardGridMaxColumns = 2 | 4;

  /**
   * Column classes for a landing card row sized to its card count, so a short row never leaves an empty track.
   */
  export function landingCardGridColumns(count: number, maxColumns: LandingCardGridMaxColumns = 4): string {
    if (maxColumns === 2 || count <= 2) return 'ui:grid-cols-1 ui:@2xl:grid-cols-2';
    if (count === 3) return 'ui:grid-cols-1 ui:@2xl:grid-cols-2 ui:@4xl:grid-cols-3';

    return 'ui:grid-cols-1 ui:@2xl:grid-cols-2 ui:@5xl:grid-cols-4';
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../tools';

  interface Props {
    count: number;
    maxColumns?: LandingCardGridMaxColumns;
    gapClass?: string;
    class?: string;
    children: Snippet;
  }

  let { count, maxColumns = 4, gapClass = 'ui:gap-6', class: className = '', children }: Props = $props();

  const columnsClass = $derived(landingCardGridColumns(count, maxColumns));
</script>

<div class="ui:@container">
  <div class={cn('ui:grid', columnsClass, gapClass, className)}>
    {@render children()}
  </div>
</div>

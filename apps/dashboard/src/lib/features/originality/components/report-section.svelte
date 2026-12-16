<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    children: Snippet;
    testId?: string;
  }

  let { title, children, testId }: Props = $props();
</script>

<section class="ui:border-border ui:bg-card flex flex-col gap-3 rounded-xl border p-4" data-testid={testId}>
  <h3 class="ui:text-muted-foreground text-xs font-semibold tracking-wide uppercase">{title}</h3>
  {@render children()}
</section>

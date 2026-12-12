<script lang="ts">
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import * as Collapsible from '@cio/ui/base/collapsible';
  import * as Field from '@cio/ui/base/field';
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    open?: boolean;
    children: Snippet;
  }

  let { title, open = $bindable(false), children }: Props = $props();
</script>

<Collapsible.Root bind:open>
  <Field.Set>
    <Field.Legend variant="label" class="mb-0 w-full">
      <Collapsible.Trigger class="flex w-full items-center justify-between gap-2 py-1 text-left">
        <span class="min-w-0 truncate">{title}</span>
        <ChevronDownIcon class={['size-4 shrink-0 transition-transform', open ? 'rotate-180' : '']} />
      </Collapsible.Trigger>
    </Field.Legend>

    <Collapsible.Content>
      <div class="pt-3">
        <Field.Group>
          {@render children()}
        </Field.Group>
      </div>
    </Collapsible.Content>
  </Field.Set>
</Collapsible.Root>

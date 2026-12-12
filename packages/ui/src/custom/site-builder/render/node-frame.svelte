<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../../tools';
  import { getSiteEditContext, type SiteNodeKind } from '../edit-context';

  interface Props {
    id: string;
    kind: SiteNodeKind;
    type?: string;
    class?: string;
    children: Snippet;
  }

  let { id, kind, type, class: className, children }: Props = $props();

  const edit = getSiteEditContext();
  const selected = $derived(edit?.selectedId() === id);
  const hovered = $derived(edit?.hoveredId?.() === id);
  const Icon = $derived(edit?.iconFor?.(kind, type));

  function handleClick(event: MouseEvent) {
    if (!edit) return;

    event.stopPropagation();

    if ((event.target as Element | null)?.closest('a')) event.preventDefault();

    edit.select(id, kind);
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!edit || event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;

    event.preventDefault();
    event.stopPropagation();
    edit.select(id, kind);
  }

  function handleEnter(event: MouseEvent) {
    event.stopPropagation();
    edit?.hover?.(id);
  }
</script>

{#if !edit}
  {@render children()}
{:else}
  <div
    data-node-id={id}
    data-node-kind={kind}
    data-node-type={type}
    role="button"
    tabindex="0"
    aria-pressed={selected}
    onclick={handleClick}
    onkeydown={handleKeydown}
    onmouseover={handleEnter}
    onfocus={() => edit.hover?.(id)}
    onmouseleave={() => edit.hover?.(null)}
    class={cn(
      'ui:group/node ui:relative ui:cursor-pointer ui:outline-none ui:border-2 ui:border-dashed ui:transition-colors',
      selected ? 'ui:border-primary' : hovered ? 'ui:border-primary/50' : 'ui:border-transparent',
      className
    )}
  >
    {#if selected || hovered}
      <div
        class="ui:pointer-events-none ui:absolute ui:left-0 ui:top-0 ui:z-30 ui:flex ui:items-center ui:gap-1.5 ui:rounded-br-md ui:bg-primary ui:px-2 ui:py-1 ui:text-xs ui:font-medium ui:text-primary-foreground ui:shadow-sm"
      >
        {#if Icon}
          <Icon size={14} class="ui:size-3.5" />
        {/if}
        <span>{edit.labelFor(kind, id, type)}</span>
      </div>
    {/if}
    {@render children()}
  </div>
{/if}

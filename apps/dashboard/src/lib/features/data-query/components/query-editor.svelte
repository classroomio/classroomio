<script lang="ts">
  import { tick } from 'svelte';
  import { Badge } from '@cio/ui/base/badge';
  import { t } from '$lib/utils/functions/translations';
  import { applyCompletion, getCompletions, highlightQuery, insertAtSelection } from '../utils/data-query-utils';
  import type { CompletionContext, CompletionItem, DataQueryDataset, HighlightKind } from '../utils/types';

  interface Props {
    value: string;
    datasets: DataQueryDataset[];
    onrun: () => void;
  }

  let { value = $bindable(''), datasets, onrun }: Props = $props();

  const TEXT = 'm-0 whitespace-pre-wrap break-words p-3 font-mono text-[13px] leading-[1.6]';
  const LINE_HEIGHT = 21;
  const TOKEN_CLASS: Record<HighlightKind, string> = {
    keyword: 'ui:text-primary font-semibold',
    function: 'text-sky-600 dark:text-sky-400',
    string: 'text-emerald-600 dark:text-emerald-400',
    number: 'text-amber-600 dark:text-amber-400',
    plain: ''
  };

  let textarea = $state<HTMLTextAreaElement>();
  let marker = $state<HTMLSpanElement>();
  let completion = $state<{ context: CompletionContext; items: CompletionItem[] } | null>(null);
  let activeIndex = $state(0);
  let popup = $state({ top: 0, left: 0 });

  // The trailing newline gives a last empty line the same height in the overlay as in the textarea.
  const segments = $derived(highlightQuery(`${value}\n`));
  const mirrorText = $derived(completion ? value.slice(0, completion.context.from) : '');

  async function setValue(next: { text: string; caret: number }) {
    value = next.text;
    completion = null;
    await tick();
    textarea?.focus();
    textarea?.setSelectionRange(next.caret, next.caret);
  }

  /** Inserts text at the caret, as clicking a schema column does. */
  export function insert(text: string) {
    if (!textarea) return;
    void setValue(insertAtSelection(value, textarea.selectionStart, textarea.selectionEnd, text));
  }

  /** Moves the caret to a character offset, as an error position link does. */
  export function focusAt(offset: number) {
    textarea?.focus();
    textarea?.setSelectionRange(offset, offset);
  }

  async function updateCompletions() {
    if (!textarea || textarea.selectionStart !== textarea.selectionEnd) {
      completion = null;
      return;
    }
    completion = getCompletions(datasets, value, textarea.selectionStart);
    activeIndex = 0;
    if (!completion) return;

    await tick();
    if (marker) popup = { top: marker.offsetTop + LINE_HEIGHT, left: marker.offsetLeft };
  }

  function accept(item: CompletionItem) {
    if (!completion) return;
    void setValue(applyCompletion(value, completion.context, item));
  }

  function onkeydown(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      completion = null;
      onrun();
      return;
    }
    if (!completion) return;

    const count = completion.items.length;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % count;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + count) % count;
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      accept(completion.items[activeIndex]!);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      completion = null;
    }
  }
</script>

<div class="relative max-h-[40vh] min-h-42.5 overflow-auto">
  <div class="relative">
    <pre aria-hidden="true" class="{TEXT} min-h-42.5">{#each segments as segment, index (index)}<span
          class={TOKEN_CLASS[segment.kind]}>{segment.text}</span
        >{/each}</pre>

    <div aria-hidden="true" class="{TEXT} pointer-events-none invisible absolute inset-x-0 top-0">
      {mirrorText}<span bind:this={marker}>&#8203;</span>
    </div>

    <textarea
      bind:this={textarea}
      bind:value
      class="{TEXT} ui:placeholder:text-muted-foreground absolute inset-0 h-full w-full resize-none overflow-hidden border-0 bg-transparent text-transparent outline-none"
      style="caret-color: var(--foreground)"
      spellcheck="false"
      autocomplete="off"
      autocapitalize="off"
      placeholder={$t('automation.data.editor.placeholder')}
      aria-label={$t('automation.data.editor.label')}
      aria-autocomplete="list"
      aria-controls="data-query-completions"
      aria-activedescendant={completion ? `data-query-completion-${activeIndex}` : undefined}
      data-testid="data-query-editor"
      oninput={updateCompletions}
      {onkeydown}
      onclick={() => (completion = null)}
      onblur={() => (completion = null)}
    ></textarea>

    {#if completion}
      <ul
        id="data-query-completions"
        role="listbox"
        class="ui:border-border ui:bg-popover absolute z-10 max-h-56 min-w-56 overflow-auto rounded-md border p-1 shadow-md"
        style="top: {popup.top}px; left: {popup.left}px"
      >
        {#each completion.items as item, index (item.kind + item.label)}
          <li
            id="data-query-completion-{index}"
            role="option"
            aria-selected={index === activeIndex}
            class="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-xs {index === activeIndex
              ? 'ui:bg-accent'
              : ''}"
            onmousedown={(event) => {
              event.preventDefault();
              accept(item);
            }}
          >
            <span class="font-mono">{item.label}</span>
            {#if item.pii}
              <Badge variant="warning" class="px-1 py-0 text-[10px]">{$t('automation.data.schema.pii')}</Badge>
            {/if}
            <span class="ui:text-muted-foreground ml-auto"
              >{item.detail ?? $t(`automation.data.editor.kinds.${item.kind}`)}</span
            >
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

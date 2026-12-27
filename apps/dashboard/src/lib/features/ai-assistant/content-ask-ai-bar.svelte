<script lang="ts">
  import { browser } from '$app/environment';
  import { tick } from 'svelte';
  import { fly, fade } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { Button } from '@cio/ui/base/button';
  import { Textarea } from '@cio/ui/base/textarea';
  import { Separator } from '@cio/ui/base/separator';
  import * as Kbd from '@cio/ui/base/kbd';
  import { t } from '$lib/utils/functions/translations';
  import { shouldIgnoreGlobalShortcut } from '$lib/utils/functions/keyboard';
  import { askAiObstacles, watchStrip } from '$features/ai-assistant/utils/ask-ai-clearance';
  import { sendPromptToAssistant } from '$features/ai-assistant/utils/store';

  interface Props {
    /** Width classes matching the page content column (e.g. mx-auto w-full max-w-3xl). */
    class?: string;
    /** Tailwind bottom offset class for the collapsed bar (e.g. bottom-4, bottom-24). */
    bottomClass?: string;
    /** Tailwind bottom offset class for the expanded input dock (e.g. bottom-0, bottom-24). */
    expandedBottomClass?: string;
  }

  let {
    class: contentClass = 'mx-auto w-full max-w-3xl',
    bottomClass = 'bottom-4',
    expandedBottomClass = 'bottom-0'
  }: Props = $props();

  const pageShellClass = 'mx-auto w-[90%] max-w-4xl px-3 sm:px-4 lg:max-w-5xl';

  let expanded = $state(false);
  let draft = $state('');
  let textareaRef: HTMLTextAreaElement | null = $state(null);
  let collapsedBar = $state<HTMLDivElement | null>(null);
  let windowHeight = $state(0);
  let isCoveringPlayer = $state(false);

  const isMac = $derived(browser && /Mac|iPhone|iPad|iPod/.test(navigator.platform));

  const expandIn = { y: 20, duration: 280, easing: cubicOut };
  const expandOut = { y: 12, duration: 200, easing: cubicOut };
  const collapseIn = { duration: 200, easing: cubicOut };
  const collapseOut = { duration: 150, easing: cubicOut };

  $effect(() => {
    if (!collapsedBar || !askAiObstacles.size) {
      isCoveringPlayer = false;

      return;
    }

    void bottomClass;
    const { top, bottom } = collapsedBar.getBoundingClientRect();

    return watchStrip(askAiObstacles, { top, bottom, windowHeight }, (isCovering) => {
      isCoveringPlayer = isCovering;
    });
  });

  async function expand() {
    expanded = true;
    await tick();
    textareaRef?.focus();
  }

  function collapse() {
    expanded = false;
  }

  function handleTextareaBlur() {
    collapse();
  }

  function submit() {
    const trimmed = draft.trim();

    if (!trimmed) {
      return;
    }

    sendPromptToAssistant(trimmed);
    draft = '';
    collapse();
  }

  function handleTextareaKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      collapse();

      return;
    }

    if (event.key !== 'Enter' || event.shiftKey) {
      return;
    }

    event.preventDefault();
    submit();
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'i') {
      return;
    }

    if (expanded) {
      return;
    }

    if (shouldIgnoreGlobalShortcut()) {
      return;
    }

    event.preventDefault();
    void expand();
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} bind:innerHeight={windowHeight} />

{#if expanded}
  <div
    class="ui:bg-background ui:border-border fixed right-0 {expandedBottomClass} left-0 z-50 border-t py-3 shadow-sm md:right-[var(--side-panel-width,0px)] md:left-[var(--sidebar-width,0px)]"
    in:fly={expandIn}
    out:fly={expandOut}
  >
    <div class={pageShellClass}>
      <div class={contentClass}>
        <Textarea
          bind:ref={textareaRef}
          bind:value={draft}
          rows={1}
          placeholder={$t('ai_assistant.content_input_placeholder')}
          aria-label={$t('ai_assistant.ask_ai_input_aria')}
          class="max-h-64 min-h-10 resize-none rounded-none shadow-none"
          onkeydown={handleTextareaKeydown}
          onblur={handleTextareaBlur}
        />
      </div>
    </div>
  </div>
{:else}
  <div
    bind:this={collapsedBar}
    class:invisible={isCoveringPlayer}
    class="pointer-events-none fixed right-0 {bottomClass} left-0 z-50 md:right-[var(--side-panel-width,0px)] md:left-[var(--sidebar-width,0px)]"
    in:fade={collapseIn}
    out:fade={collapseOut}
  >
    <div class={pageShellClass}>
      <div class={`flex justify-center ${contentClass}`}>
        <Button
          variant="outline"
          class="ui:bg-background ui:dark:bg-background pointer-events-auto shadow-sm"
          aria-label={$t('ai_assistant.ask_ai_expand_aria')}
          onclick={() => expand()}
          onmouseenter={() => expand()}
        >
          {$t('ai_assistant.ask_ai')}
          <Separator orientation="vertical" class="h-4!" />
          <span class="ui:text-muted-foreground flex items-center gap-0.5 font-normal">
            {#if isMac}
              <Kbd.Root>⌘</Kbd.Root>
            {:else}
              <Kbd.Root>Ctrl</Kbd.Root>
            {/if}
            <Kbd.Root>I</Kbd.Root>
          </span>
        </Button>
      </div>
    </div>
  </div>
{/if}

<script lang="ts">
  import { onMount } from 'svelte';
  import { domToInlineText, domToRichHtml } from '@cio/ui/custom/site-builder/inline-edit';
  import type { SiteInlineEdit } from '../../utils/types';

  interface Props {
    edit: SiteInlineEdit;
    oncommit: (value: string) => void;
    oncancel: () => void;
  }

  let { edit, oncommit, oncancel }: Props = $props();

  let element = $state<HTMLElement>();
  let isFinished = false;

  function finish(shouldCommit: boolean) {
    if (isFinished || !element) return;

    isFinished = true;

    if (!shouldCommit) {
      oncancel();

      return;
    }

    oncommit(edit.mode === 'inline' ? domToInlineText(element) : domToRichHtml(element));
  }

  function handleKeydown(event: KeyboardEvent) {
    event.stopPropagation();

    if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);

      return;
    }

    if (event.key === 'Enter' && (edit.mode === 'inline' || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      finish(true);
    }
  }

  onMount(() => {
    if (!element) return;

    element.innerHTML = edit.html;
    element.focus();

    const selection = window.getSelection();
    const range = document.createRange();

    range.selectNodeContents(element);
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
</script>

<div
  bind:this={element}
  class="ui:outline-primary absolute outline-2 outline-offset-2"
  style:top="{edit.rect.top}px"
  style:left="{edit.rect.left}px"
  style:width="{edit.rect.width}px"
  style:min-height="{edit.rect.height}px"
  style:font-family={edit.styles.fontFamily}
  style:font-size={edit.styles.fontSize}
  style:font-weight={edit.styles.fontWeight}
  style:line-height={edit.styles.lineHeight}
  style:letter-spacing={edit.styles.letterSpacing}
  style:text-align={edit.styles.textAlign}
  style:text-transform={edit.styles.textTransform}
  style:color={edit.styles.color}
  contenteditable="true"
  role="textbox"
  tabindex="0"
  aria-multiline={edit.mode === 'rich'}
  onkeydown={handleKeydown}
  onblur={() => finish(true)}
></div>

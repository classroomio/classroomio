<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import { TextEditor } from '$features/ui';
  import { t } from '$lib/utils/functions/translations';
  import type { TiptapEditor } from '@cio/ui/custom/editor';
  import { findNoteEditorExtras } from '../../utils/block-host';
  import type { BlockEditProps } from '../../utils/types';

  let { block, content, locale, onContentChange }: BlockEditProps<'note'> = $props();

  const extras = findNoteEditorExtras();

  let editorInstance = $state<TiptapEditor>();
  let loadedLocale = '';

  $effect(() => {
    if (locale === loadedLocale) return;

    loadedLocale = locale;
    editorInstance?.commands.setContent(content);
  });

  function handleReady(nextEditor: TiptapEditor) {
    editorInstance = nextEditor;
    extras?.onReady(block.id, nextEditor);
  }
</script>

<Block.Note editable>
  {#snippet editor()}
    <TextEditor
      {content}
      class={extras?.bare ? 'ui:z-0 z-0' : 'ui:z-0 z-0 min-h-[250px]'}
      showToolBar={!extras?.bare}
      frameless={extras?.bare}
      showDragHandle={!extras?.bare}
      editorClass={extras?.bare ? 'min-h-8 ui:px-3 ui:py-2' : 'lesson-note'}
      extraExtensions={extras?.extensions}
      onChange={(nextContent: unknown) => onContentChange(`${nextContent}`)}
      onReady={handleReady}
      onEditorDestroy={() => extras?.onDestroy(block.id)}
      placeholder={$t(extras?.placeholderKey ?? 'course.navItem.lessons.materials.tabs.note.placeholder')}
    />
  {/snippet}
</Block.Note>

<script module lang="ts">
  // Module-level singleton: one Promise shared across all mounted instances.
  // Dynamic imports are already cached by the JS engine after the first load,
  // but reusing the same Promise avoids redundant microtask chains on remounts.
  let pending: Promise<typeof import('@cio/ui/custom/editor')> | null = null;

  function loadEditor() {
    pending ??= import('@cio/ui/custom/editor');
    return pending;
  }

  /** Warm the editor chunk without mounting an instance (e.g. on newsfeed page load). */
  export function preloadTextEditor() {
    return loadEditor();
  }
</script>

<script lang="ts">
  // Type-only imports are erased at build time — no static TipTap dependency.
  import type { EditorToolbarPreset, HTMLContent, TiptapEditor, Extensions } from '@cio/ui/custom/editor';
  import type { Snippet } from 'svelte';
  import { cn } from '@cio/ui/tools';
  import { uploadImage } from '$lib/utils/services/upload';
  import { queryUnsplash, trackUnsplashDownload } from './upload-widget/utils';

  interface Props {
    placeholder?: string | ((node: any) => string);
    content?: HTMLContent;
    showToolBar?: boolean;
    toolbarPreset?: EditorToolbarPreset;
    toolbarTrailing?: Snippet<[]>;
    editable?: boolean;
    enablePersistence?: boolean;
    contentStorageKey?: string;
    editableStorageKey?: string;
    class?: string;
    editorClass?: string;
    frameless?: boolean;
    showDragHandle?: boolean;
    onChange?: (content: HTMLContent) => void;
    onReady?: (editor: TiptapEditor) => void;
    onEditorDestroy?: () => void;
    expandable?: boolean;
    expanded?: boolean;
    expandedTitle?: string;
    expandedDescription?: string;
    extraExtensions?: Extensions;
  }

  let {
    content = '',
    showToolBar = true,
    toolbarPreset = 'default',
    toolbarTrailing,
    editable = true,
    enablePersistence = false,
    contentStorageKey = 'edra-content',
    editableStorageKey = 'edra-editable',
    class: className = '',
    editorClass = '',
    frameless = false,
    showDragHandle = true,
    placeholder = 'Welcome to ClassroomIO',
    onChange,
    onReady,
    onEditorDestroy,
    expandable = false,
    expanded = $bindable(false),
    expandedTitle = '',
    expandedDescription = '',
    extraExtensions
  }: Props = $props();
</script>

{#await loadEditor()}
  <div
    class={cn(
      'ui:bg-background relative flex w-full flex-col',
      !frameless && 'rounded-md border border-dashed',
      className
    )}
    aria-busy="true"
    aria-hidden="true"
  >
    {#if showToolBar}
      <div class={cn('ui:bg-muted/50 h-9 shrink-0', !frameless && 'border-b border-dashed')}></div>
    {/if}
    <div class={cn('ui:bg-muted/50 relative h-full w-full animate-pulse overflow-auto p-4', editorClass)}></div>
  </div>
{:then { Editor }}
  <Editor
    {content}
    {showToolBar}
    {toolbarPreset}
    {toolbarTrailing}
    {editable}
    {enablePersistence}
    {contentStorageKey}
    {editableStorageKey}
    class={className}
    {editorClass}
    {frameless}
    {showDragHandle}
    {placeholder}
    onContentChange={onChange}
    onEditorReady={onReady}
    {onEditorDestroy}
    onImageUpload={uploadImage}
    onSearchUnsplash={queryUnsplash}
    onUnsplashSelect={trackUnsplashDownload}
    {expandable}
    bind:expanded
    {expandedTitle}
    {expandedDescription}
    {extraExtensions}
  />
{/await}

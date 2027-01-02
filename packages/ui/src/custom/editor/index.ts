export { default as Editor } from './editor.svelte';
export { default as ImageUploadModal } from './ui/components/image-upload-modal.svelte';
export { KbPageCommentMark } from './extensions/kb-page-comment';
export { KbPageLinkMark } from './extensions/kb-page-link';
export type { KbPageLinkTarget } from './extensions/kb-page-link';
export { VideoTimestampMark } from './extensions/video-timestamp';
export type { VideoTimestampTarget } from './extensions/video-timestamp';
export { TABLE_OF_CONTENTS_INITIAL_CONTENT } from './extensions/table-of-contents';
export type {
  HTMLContent,
  Content,
  Editor as TiptapEditor,
  EditorToolbarPreset,
  UnsplashPhoto,
  Extensions
} from './types';

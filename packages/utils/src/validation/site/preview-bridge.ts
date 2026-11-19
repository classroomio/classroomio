import type { TSiteChrome } from './chrome';
import type { TSitePageDocument } from './document';
import type { TSiteBreakpoint } from './node';
import type { TSiteTheme } from './theme';

export type TSiteEditorToPreviewMessage =
  | {
      type: 'draft:update';
      document: TSitePageDocument;
      chrome: TSiteChrome;
      theme: TSiteTheme;
      data: Record<string, unknown>;
    }
  | { type: 'select'; nodeId: string | null }
  | { type: 'hover'; nodeId: string | null }
  | { type: 'breakpoint'; value: TSiteBreakpoint };

export type TSitePreviewToEditorMessage =
  | { type: 'ready' }
  | { type: 'node:click'; nodeId: string }
  | { type: 'node:hover'; nodeId: string | null }
  | { type: 'inline-edit'; nodeId: string; prop: string; value: string }
  | { type: 'drop-target'; parentId: string; index: number };

export const SITE_EDITOR_TO_PREVIEW_TYPES = ['draft:update', 'select', 'hover', 'breakpoint'] as const;
export const SITE_PREVIEW_TO_EDITOR_TYPES = [
  'ready',
  'node:click',
  'node:hover',
  'inline-edit',
  'drop-target'
] as const;

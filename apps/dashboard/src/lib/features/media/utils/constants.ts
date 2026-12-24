import type { Component } from 'svelte';
import FileIcon from '@lucide/svelte/icons/file';
import FileTextIcon from '@lucide/svelte/icons/file-text';
import CodeXmlIcon from '@lucide/svelte/icons/code-xml';
import FileVideoIcon from '@lucide/svelte/icons/file-video';
import ImageIcon from '@lucide/svelte/icons/image';
import Music2Icon from '@lucide/svelte/icons/music-2';
import PackageIcon from '@lucide/svelte/icons/package';

import type { AssetKindFilter, AssetStatusFilter } from './types';

export const ASSET_KIND_OPTIONS: AssetKindFilter[] = [
  'all',
  'video',
  'document',
  'html',
  'image',
  'audio',
  'scorm',
  'other'
];

export const ASSET_STATUS_OPTIONS: AssetStatusFilter[] = ['all', 'active', 'archived'];

export const KIND_ICON_MAP: Record<string, Component> = {
  video: FileVideoIcon,
  document: FileTextIcon,
  html: CodeXmlIcon,
  image: ImageIcon,
  audio: Music2Icon,
  scorm: PackageIcon,
  other: FileIcon
};

export function getKindIcon(kindValue: string): Component {
  return KIND_ICON_MAP[kindValue] ?? FileIcon;
}

export const MEDIA_UPLOAD_MAX_FILES = 5;
export const MEDIA_UPLOAD_MAX_CONCURRENT = 5;
export const MEDIA_UPLOAD_MAX_CONCURRENT_VIDEO_ENCODES = 2;
export const MEDIA_UPLOAD_MAX_FILE_BYTES = 1024 * 1024 * 1024;

export const MEDIA_UPLOAD_SOURCE_VIDEO_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska'
] as const;

// The browser HLS encoder reads input with Mediabunny, which has no AVI demuxer.
export const MEDIA_UPLOAD_BROWSER_ENCODED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/x-matroska'] as const;

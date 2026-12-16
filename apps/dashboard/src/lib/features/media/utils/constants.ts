import type { Component } from 'svelte';
import FileIcon from '@lucide/svelte/icons/file';
import FileTextIcon from '@lucide/svelte/icons/file-text';
import FileVideoIcon from '@lucide/svelte/icons/file-video';
import ImageIcon from '@lucide/svelte/icons/image';
import LinkIcon from '@lucide/svelte/icons/link';
import Music2Icon from '@lucide/svelte/icons/music-2';
import PackageIcon from '@lucide/svelte/icons/package';
import UploadIcon from '@lucide/svelte/icons/upload';
import VideoIcon from '@lucide/svelte/icons/video';
import YoutubeIcon from '@lucide/svelte/icons/youtube';
import { VimeoIcon } from '@cio/ui/custom/vimeo-link-form';

import type { AddMediaVideoTab, AssetKindFilter, AssetStatusFilter, MediaUploadKind } from './types';

export const ASSET_KIND_OPTIONS: AssetKindFilter[] = ['all', 'video', 'document', 'image', 'audio', 'scorm', 'other'];

export const ASSET_STATUS_OPTIONS: AssetStatusFilter[] = ['all', 'active', 'archived'];

export const KIND_ICON_MAP: Record<string, Component> = {
  video: FileVideoIcon,
  document: FileTextIcon,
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

export const MEDIA_UPLOAD_VIDEO_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska'
] as const;

export const ADD_MEDIA_KINDS: MediaUploadKind[] = ['video', 'document'];

export const ADD_MEDIA_KIND_ICONS: Record<MediaUploadKind, Component> = {
  video: VideoIcon,
  document: FileTextIcon
};

export const ADD_MEDIA_VIDEO_TABS: { value: AddMediaVideoTab; title: string; icon: Component; iconClass: string }[] = [
  { value: 'upload', title: 'media_manager.upload.add_media.tabs.upload', icon: UploadIcon, iconClass: '' },
  {
    value: 'youtube',
    title: 'media_manager.upload.add_media.tabs.youtube',
    icon: YoutubeIcon,
    iconClass: 'custom text-red-600'
  },
  {
    value: 'vimeo',
    title: 'media_manager.upload.add_media.tabs.vimeo',
    icon: VimeoIcon,
    iconClass: 'custom text-sky-500'
  },
  { value: 'embed', title: 'media_manager.upload.add_media.tabs.embed', icon: LinkIcon, iconClass: '' }
];

const MEDIA_LIBRARY_HELP_URL = 'https://classroomio.com/help/build-courses/upload-files-to-your-media-library';

export const ADD_MEDIA_HELP_URLS = {
  upload: MEDIA_LIBRARY_HELP_URL,
  links: `${MEDIA_LIBRARY_HELP_URL}#add-a-video-link-instead`
};

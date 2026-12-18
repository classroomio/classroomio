import type { Component } from 'svelte';
import FileIcon from '@lucide/svelte/icons/file';
import FileTextIcon from '@lucide/svelte/icons/file-text';
import CodeXmlIcon from '@lucide/svelte/icons/code-xml';
import FileVideoIcon from '@lucide/svelte/icons/file-video';
import HardDriveIcon from '@lucide/svelte/icons/hard-drive';
import ImageIcon from '@lucide/svelte/icons/image';
import LibraryIcon from '@lucide/svelte/icons/library';
import LinkIcon from '@lucide/svelte/icons/link';
import Music2Icon from '@lucide/svelte/icons/music-2';
import PackageIcon from '@lucide/svelte/icons/package';
import UploadIcon from '@lucide/svelte/icons/upload';
import VideoIcon from '@lucide/svelte/icons/video';
import YoutubeIcon from '@lucide/svelte/icons/youtube';
import { VimeoIcon } from '@cio/ui/custom/vimeo-link-form';

import type {
  AddMediaLinkProvider,
  AddMediaVideoTab,
  AssetKindFilter,
  AssetStatusFilter,
  MediaUploadKind
} from './types';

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
export const MEDIA_UPLOAD_MAX_CONCURRENT_SCORM = 1;
export const MEDIA_UPLOAD_MAX_FILE_BYTES = 1024 * 1024 * 1024;

export const MEDIA_UPLOAD_VIDEO_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska'
] as const;

export const MEDIA_UPLOAD_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

export const MEDIA_UPLOAD_SCORM_MIME_TYPE = 'application/zip';
export const MEDIA_UPLOAD_SCORM_ACCEPT = '.zip,application/zip,application/x-zip-compressed';

export const ADD_MEDIA_KINDS: MediaUploadKind[] = ['video', 'document', 'image', 'scorm'];

export const ADD_MEDIA_KIND_ICONS: Record<MediaUploadKind, Component> = {
  video: VideoIcon,
  document: FileTextIcon,
  image: ImageIcon,
  scorm: PackageIcon
};

export const ADD_MEDIA_STORAGE_LIMIT_GB = 50;
export const ADD_MEDIA_STORAGE_LIMIT_BYTES = ADD_MEDIA_STORAGE_LIMIT_GB * 1024 * 1024 * 1024;

export const ADD_MEDIA_VIDEO_TABS: { value: AddMediaVideoTab; title: string; icon: Component; iconClass: string }[] = [
  {
    value: 'upload',
    title: 'media_manager.upload.add_media.tabs.upload',
    icon: UploadIcon,
    iconClass: 'custom text-blue-600'
  },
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
  {
    value: 'embed',
    title: 'media_manager.upload.add_media.tabs.embed',
    icon: LinkIcon,
    iconClass: 'custom text-violet-600'
  },
  {
    value: 'library',
    title: 'media_manager.upload.add_media.tabs.library',
    icon: LibraryIcon,
    iconClass: 'custom text-green-600'
  },
  {
    value: 'google_drive',
    title: 'media_manager.upload.add_media.tabs.google_drive',
    icon: HardDriveIcon,
    iconClass: 'custom text-amber-600'
  }
];

export const ADD_MEDIA_VIDEO_SUBTITLE_KEYS: Record<AddMediaVideoTab, string> = {
  upload: 'media_manager.upload.add_media.video.description',
  youtube: 'media_manager.upload.add_media.links.youtube.subtitle',
  vimeo: 'media_manager.upload.add_media.links.vimeo.subtitle',
  embed: 'media_manager.upload.add_media.links.embed.subtitle',
  library: 'media_manager.upload.add_media.sources.library.video',
  google_drive: 'media_manager.upload.add_media.sources.google_drive'
};

export const ADD_MEDIA_LINK_PROVIDERS: AddMediaLinkProvider[] = ['youtube', 'vimeo', 'embed'];

const MEDIA_LIBRARY_HELP_URL = 'https://classroomio.com/help/build-courses/upload-files-to-your-media-library';

export const VIMEO_DOMAIN_PRIVACY_HELP_URL =
  'https://help.vimeo.com/hc/en-us/articles/30030693052305-How-do-I-set-up-domain-level-privacy';

export const ADD_MEDIA_HELP_URLS = {
  upload: MEDIA_LIBRARY_HELP_URL,
  links: `${MEDIA_LIBRARY_HELP_URL}#add-a-video-link-instead`
};

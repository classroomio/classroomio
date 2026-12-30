import type { Component, Snippet } from 'svelte';
import type { TLocale } from '@cio/db/types';
import type { UnsplashPhoto } from '@cio/ui/custom/editor';
import type {
  TBlockCreate,
  TBlockDataByType,
  TBlockType,
  TPlacementMove,
  TPlacementUpdate,
  TVideoBlockData
} from '@cio/utils/validation/block';
import type { LessonVideoStudioControls } from '$features/lesson-video/utils/types';
import { classroomio, type InferResponseType } from '$lib/utils/services/api';

type BlocksRoute = (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['blocks'];

export type CreateHtmlPageRequest = BlocksRoute['html-pages']['$post'];
export type GenerateHtmlPageRequest = BlocksRoute['html-pages']['generate']['$post'];
export type GetHtmlPageRequest = BlocksRoute['html-pages'][':assetId']['$get'];
export type RenameHtmlPageRequest = BlocksRoute['html-pages'][':assetId']['$put'];
export type HtmlPage = Extract<InferResponseType<CreateHtmlPageRequest>, { success: true }>['data'];

export type BlockRecord = Extract<InferResponseType<BlocksRoute['$get']>, { success: true }>['data'][number];

export type BlockOf<K extends TBlockType> = Omit<BlockRecord, 'type' | 'data'> & {
  type: K;
  data: TBlockDataByType[K];
};

/** What a view renders: one block's data and its text in the locale being read. */
export interface BlockViewModel<K extends TBlockType = TBlockType> {
  id: string;
  type: K;
  data: TBlockDataByType[K];
  content: string;
}

export interface BlockViewProps<K extends TBlockType> {
  block: BlockViewModel<K>;
  index: number;
}

export interface BlockEditProps<K extends TBlockType> {
  block: BlockOf<K>;
  index: number;
  content: string;
  locale: TLocale;
  onDataChange: (data: TBlockDataByType[K]) => void;
  /** Saves the data now. Resolves with whether the server kept it. */
  onDataCommit: (data: TBlockDataByType[K]) => Promise<boolean>;
  onContentChange: (content: string) => void;
  /** Opens the type's source picker; undefined when the type has none. */
  onRequestSource?: () => void;
  /** Opens the image picker. Resolves with the chosen image URL, or null when dismissed. */
  onRequestImage: () => Promise<string | null>;
  /** Opens the video picker. Resolves with the chosen video, or null when dismissed. */
  onRequestVideo: () => Promise<TVideoBlockData | null>;
  /** The lesson video studio; undefined where the viewer cannot make or change lesson videos. */
  lessonVideoStudio?: LessonVideoStudioControls;
}

export interface BlockPickerProps<K extends TBlockType> {
  open: boolean;
  onPick: (items: TBlockDataByType[K][]) => void;
  /** Takes a Video Maker video of the media library, which becomes a block of its own type. */
  onPickVideoMaker?: (video: TBlockDataByType['lesson_video']) => void;
  onClose: () => void;
}

/** `photo` is there for a photo from Unsplash, whose photographer has to be credited. */
export interface ImagePickerProps extends Omit<BlockPickerProps<'image'>, 'onPick'> {
  onPick: (items: TBlockDataByType['image'][], photo?: UnsplashPhoto) => void;
  /** One more tab, which the picker opens on. */
  extraTab?: { label: string; content: Snippet };
  title?: string;
  hasLink?: boolean;
  hasSteadyHeight?: boolean;
}

export interface BlockInitialContent<K extends TBlockType> {
  data: TBlockDataByType[K];
  content?: string;
}

export interface BlockEditorUi<K extends TBlockType> {
  icon: Component;
  edit: Component<BlockEditProps<K>>;
  picker?: Component<BlockPickerProps<K>>;
  /** The block a menu click inserts; null when the author must pick a source first. */
  createInitial: () => BlockInitialContent<K> | null;
}

export type BlockEditRegistry = { [K in TBlockType]: BlockEditorUi<K> };

export interface BlockVideoPlayerProps {
  block: BlockViewModel<'video'>;
  index: number;
}

/** What a surface (lesson page, public page) supplies so the same views render there. */
export interface BlockViewHost {
  videoPlayer: Snippet<[BlockVideoPlayerProps]>;
  /** The lesson a signed-in member reads; absent where anyone can read. */
  lesson?: { courseId: string; lessonId: string; hasComments: boolean };
}

/** What the editor and its pickers need from the surface they run on. */
export interface BlockEditHost {
  courseId: string;
  lessonId: string;
  lessonVideoStudio?: LessonVideoStudioControls;
}

/** The outcome of a data save. A conflict means another save landed first, so the caller can reload and retry. */
export type BlockDataSaveResult =
  | { status: 'saved'; record: BlockRecord }
  | { status: 'conflict'; reason: string }
  | { status: 'failed' };

/** A place that holds an ordered list of blocks, such as a lesson. */
export interface BlockOwner {
  list(): Promise<BlockRecord[] | null>;
  create(input: TBlockCreate): Promise<BlockRecord | null>;
  updateData(blockId: string, data: Record<string, unknown>, expectedVersion: number): Promise<BlockDataSaveResult>;
  updateContent(
    blockId: string,
    locale: TLocale,
    content: string,
    expectedVersion: number
  ): Promise<BlockRecord | null>;
  updatePlacement(placementId: string, settings: TPlacementUpdate): Promise<BlockRecord | null>;
  move(placementId: string, anchor: TPlacementMove): Promise<BlockRecord | null>;
  remove(placementId: string): Promise<boolean>;
}

import BookOpenIcon from '@lucide/svelte/icons/book-open';
import ChartColumnIcon from '@lucide/svelte/icons/chart-column';
import CodeXmlIcon from '@lucide/svelte/icons/code-xml';
import FileTextIcon from '@lucide/svelte/icons/file-text';
import GalleryHorizontalEndIcon from '@lucide/svelte/icons/gallery-horizontal-end';
import ImageIcon from '@lucide/svelte/icons/image';
import ListChecksIcon from '@lucide/svelte/icons/list-checks';
import ListCollapseIcon from '@lucide/svelte/icons/list-collapse';
import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
import PanelsTopLeftIcon from '@lucide/svelte/icons/panels-top-left';
import PresentationIcon from '@lucide/svelte/icons/presentation';
import VideoIcon from '@lucide/svelte/icons/video';
import type { TBlockType } from '@cio/utils/validation/block';
import AccordionEdit from '../components/accordion/accordion-edit.svelte';
import { getAccordionExampleCopy } from '../components/accordion/accordion-labels';
import { createExampleAccordion } from '../components/accordion/accordion-utils';
import ChartEdit from '../components/chart/chart-edit.svelte';
import { getChartExampleCopy } from '../components/chart/chart-labels';
import { createExampleChart } from '../components/chart/chart-utils';
import DocumentEdit from '../components/document/document-edit.svelte';
import DocumentPicker from '../components/document/document-picker.svelte';
import { createExampleDocument } from '../components/document/document-utils';
import FlashcardsEdit from '../components/flashcards/flashcards-edit.svelte';
import { getFlashcardsExampleCopy } from '../components/flashcards/flashcards-labels';
import { createExampleFlashcards } from '../components/flashcards/flashcards-utils';
import HtmlEdit from '../components/html/html-edit.svelte';
import HtmlPicker from '../components/html/html-picker.svelte';
import ClapperboardIcon from '@lucide/svelte/icons/clapperboard';
import ImageEdit from '../components/image/image-edit.svelte';
import ImagePicker from '../components/image/image-picker.svelte';
import LessonVideoEdit from '../components/lesson-video/lesson-video-edit.svelte';
import { createExampleImage } from '../components/image/image-utils';
import MultipleChoiceEdit from '../components/multiple-choice/multiple-choice-edit.svelte';
import { getMultipleChoiceExampleCopy } from '../components/multiple-choice/multiple-choice-labels';
import { createExampleMultipleChoice } from '../components/multiple-choice/multiple-choice-utils';
import ProcessEdit from '../components/process/process-edit.svelte';
import { getProcessExampleCopy } from '../components/process/process-labels';
import { createExampleProcess } from '../components/process/process-utils';
import NoteEdit from '../components/note/note-edit.svelte';
import { EXAMPLE_NOTE_HTML } from '../components/note/note-utils';
import SlidesEdit from '../components/slides/slides-edit.svelte';
import SlidesPicker from '../components/slides/slides-picker.svelte';
import { EXAMPLE_SLIDE } from '../components/slides/slides-utils';
import TabsEdit from '../components/tabs/tabs-edit.svelte';
import { getTabsExampleCopy } from '../components/tabs/tabs-labels';
import { createExampleTabs } from '../components/tabs/tabs-utils';
import VideoEdit from '../components/video/video-edit.svelte';
import VideoPicker from '../components/video/video-picker.svelte';
import { createExampleVideo } from '../components/video/video-utils';
import type { BlockEditorUi, BlockEditRegistry } from './types';

export const BLOCK_EDITORS: BlockEditRegistry = {
  note: {
    icon: BookOpenIcon,
    edit: NoteEdit,
    createInitial: () => ({ data: {}, content: EXAMPLE_NOTE_HTML })
  },
  video: {
    icon: VideoIcon,
    edit: VideoEdit,
    picker: VideoPicker,
    createInitial: () => ({ data: createExampleVideo() })
  },
  slides: {
    icon: PresentationIcon,
    edit: SlidesEdit,
    picker: SlidesPicker,
    createInitial: () => ({ data: { ...EXAMPLE_SLIDE } })
  },
  document: {
    icon: FileTextIcon,
    edit: DocumentEdit,
    picker: DocumentPicker,
    createInitial: () => ({ data: createExampleDocument() })
  },
  image: {
    icon: ImageIcon,
    edit: ImageEdit,
    picker: ImagePicker,
    createInitial: () => ({ data: createExampleImage() })
  },
  chart: {
    icon: ChartColumnIcon,
    edit: ChartEdit,
    createInitial: () => {
      const copy = getChartExampleCopy();
      const data = createExampleChart(copy);

      return { data };
    }
  },
  flashcards: {
    icon: GalleryHorizontalEndIcon,
    edit: FlashcardsEdit,
    createInitial: () => {
      const copy = getFlashcardsExampleCopy();
      const data = createExampleFlashcards(copy);

      return { data };
    }
  },
  tabs: {
    icon: PanelsTopLeftIcon,
    edit: TabsEdit,
    createInitial: () => {
      const copy = getTabsExampleCopy();
      const data = createExampleTabs(copy);

      return { data };
    }
  },
  accordion: {
    icon: ListCollapseIcon,
    edit: AccordionEdit,
    createInitial: () => {
      const copy = getAccordionExampleCopy();
      const data = createExampleAccordion(copy);

      return { data };
    }
  },
  multiple_choice: {
    icon: ListChecksIcon,
    edit: MultipleChoiceEdit,
    createInitial: () => {
      const copy = getMultipleChoiceExampleCopy();
      const data = createExampleMultipleChoice(copy);

      return { data };
    }
  },
  process: {
    icon: ArrowRightIcon,
    edit: ProcessEdit,
    createInitial: () => {
      const copy = getProcessExampleCopy();
      const data = createExampleProcess(copy);

      return { data };
    }
  },
  html: {
    icon: CodeXmlIcon,
    edit: HtmlEdit,
    picker: HtmlPicker,
    createInitial: () => null
  },
  lesson_video: {
    icon: ClapperboardIcon,
    edit: LessonVideoEdit,
    createInitial: () => ({ data: { language: 'en' } })
  }
};

export function getBlockEditor<K extends TBlockType>(type: K): BlockEditorUi<K> {
  return BLOCK_EDITORS[type] as BlockEditorUi<K>;
}

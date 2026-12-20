import type { en } from '@/feature/teach/translations/en';
import type { QuestionTypeKey } from '@/feature/teach/types/teach';

/** `teachCatalog` keys naming each question type. */
export const QUESTION_TYPE_KEYS = {
  RADIO: 'questionTypeRadio',
  CHECKBOX: 'questionTypeCheckbox',
  TEXTAREA: 'questionTypeTextarea',
  TRUE_FALSE: 'questionTypeTrueFalse',
  SHORT_ANSWER: 'questionTypeShortAnswer',
  NUMERIC: 'questionTypeNumeric',
  FILL_BLANK: 'questionTypeFillBlank',
  FILE_UPLOAD: 'questionTypeFileUpload',
  MATCHING: 'questionTypeMatching',
  ORDERING: 'questionTypeOrdering',
  HOTSPOT: 'questionTypeHotspot',
  LINK: 'questionTypeLink',
  WORD_BANK: 'questionTypeWordBank',
  STAR: 'questionTypeStar',
  VIDEO_RECORDING: 'questionTypeVideoRecording',
  THUMBS: 'questionTypeThumbs'
} as const satisfies Record<QuestionTypeKey, keyof typeof en>;

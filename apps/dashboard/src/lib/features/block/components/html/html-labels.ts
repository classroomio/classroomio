import type { HtmlBlockLabels, HtmlSourceDialogLabels } from '@cio/ui/custom/block';
import { browser } from '$app/environment';
import { t } from '$lib/utils/functions/translations';

const KEY = 'course.navItem.lessons.materials.blocks.html';
const CODE_PLACEHOLDER = '<!doctype html>\n<html>…</html>';
const TIP_KEYS = [
  'sidebar_drag',
  'block_preview',
  'more_blocks',
  'ask_ai',
  'mode_toggle',
  'search',
  'add_content',
  'arrow_keys',
  'block_drag',
  'version_history',
  'submissions_board'
];

function getTips(): string[] {
  const isMac = browser && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  const modifier = isMac ? '⌘' : 'Ctrl';

  return TIP_KEYS.map((key) => t.get(`${KEY}.tips.${key}`, { modifier }));
}

export function getHtmlBlockLabels(): HtmlBlockLabels {
  return {
    frameTitle: t.get(`${KEY}.frame_title`),
    interact: t.get(`${KEY}.interact`),
    fullScreen: t.get(`${KEY}.full_screen`),
    more: t.get(`${KEY}.more`),
    change: t.get(`${KEY}.change`),
    download: t.get(`${KEY}.download`),
    immediateInteraction: t.get(`${KEY}.immediate_interaction`),
    immediateInteractionHint: t.get(`${KEY}.immediate_interaction_hint`),
    resizeWidth: t.get(`${KEY}.resize_width`),
    resizeHeight: t.get(`${KEY}.resize_height`),
    editWithAi: t.get(`${KEY}.edit_with_ai`),
    aiPlaceholder: t.get(`${KEY}.ai_edit_placeholder`),
    aiSubmit: t.get(`${KEY}.ai_edit_submit`),
    generating: t.get(`${KEY}.generating`),
    rename: t.get(`${KEY}.rename`)
  };
}

export function getHtmlSourceDialogLabels(): HtmlSourceDialogLabels {
  return {
    title: t.get(`${KEY}.dialog_title`),
    addTab: t.get(`${KEY}.add_tab`),
    libraryTab: t.get(`${KEY}.library_tab`),
    codeTab: t.get(`${KEY}.code_tab`),
    upload: t.get(`${KEY}.upload`),
    uploadHint: t.get(`${KEY}.upload_hint`),
    createWithAi: t.get(`${KEY}.create_with_ai`),
    describePlaceholder: t.get(`${KEY}.describe_placeholder`),
    beta: t.get(`${KEY}.beta`),
    generate: t.get(`${KEY}.generate`),
    generating: t.get(`${KEY}.generating`),
    removeTemplate: t.get(`${KEY}.remove_template`),
    codePlaceholder: CODE_PLACEHOLDER,
    insert: t.get(`${KEY}.insert`),
    tipLabel: t.get(`${KEY}.tip_label`),
    tipPosition: (current, total) => t.get(`${KEY}.tip_position`, { current, total }),
    tips: getTips()
  };
}

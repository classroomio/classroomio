import { text } from '../shared';

/** How Moodle writes an empty field in a backup. */
const MOODLE_NULL = '$@NULL@$';

export function moodleText(node: unknown) {
  const value = text(node);

  return value === MOODLE_NULL ? '' : value;
}

export function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** A Moodle text field as HTML: 1 is HTML, 0 is HTML with line breaks kept, plain text and Markdown are shown as text. */
export function moodleHtml(value: string, format: string) {
  if (!value) return '';
  const kind = format.trim();
  if (kind === '0') return value.replace(/\r?\n/g, '<br>');
  if (kind === '2' || kind === '4') {
    return value
      .split(/\r?\n\s*\r?\n/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean)
      .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\r?\n/g, '<br>')}</p>`)
      .join('');
  }

  return value;
}

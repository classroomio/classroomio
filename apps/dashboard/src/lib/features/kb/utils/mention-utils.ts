import { renderKbPageCommentMentions } from '@cio/utils/functions/kb-page-comment-mentions';

export { renderKbPageCommentMentions };

const OPEN_MENTION_REGEX = /(?:^|\s)@([^\n@[\]()]*)$/;

/**
 * True while a draft ends in an unfinished `@query` that still matches someone in the mention picker,
 * so autosave waits for the pick instead of saving the raw `@query` text.
 */
export function isPickingKbCommentMention(draft: string, mentionLabels: string[]): boolean {
  const match = OPEN_MENTION_REGEX.exec(draft);

  if (!match) {
    return false;
  }

  const query = match[1]!.toLowerCase();

  return mentionLabels.some((label) => label.toLowerCase().includes(query));
}

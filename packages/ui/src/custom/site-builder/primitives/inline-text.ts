export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'br' }
  | { type: 'tag'; tag: 'strong' | 'em'; children: InlineNode[] };

const INLINE_TAG_REGEX = /<(\/?)(strong|em|br)\s*\/?>/gi;

/**
 * Parses the inline markup headlines may carry (strong, em, br) into a tree. Anything else stays literal text,
 * so the result can be rendered without {@html}.
 */
export function parseInlineText(input: string): InlineNode[] {
  const root: InlineNode[] = [];
  const stack: { tag: 'strong' | 'em'; children: InlineNode[] }[] = [];
  const current = () => (stack.length > 0 ? stack[stack.length - 1].children : root);
  let cursor = 0;

  for (const match of input.matchAll(INLINE_TAG_REGEX)) {
    const index = match.index ?? 0;
    if (index > cursor) current().push({ type: 'text', value: input.slice(cursor, index) });
    cursor = index + match[0].length;

    const tag = match[2].toLowerCase();
    if (tag === 'br') {
      current().push({ type: 'br' });
      continue;
    }

    if (match[1] === '/') {
      const open = stack.pop();
      if (open) (stack.length > 0 ? stack[stack.length - 1].children : root).push({ type: 'tag', ...open });
      continue;
    }

    stack.push({ tag: tag as 'strong' | 'em', children: [] });
  }

  if (cursor < input.length) current().push({ type: 'text', value: input.slice(cursor) });

  while (stack.length > 0) {
    const open = stack.pop()!;
    (stack.length > 0 ? stack[stack.length - 1].children : root).push({ type: 'tag', ...open });
  }

  return root;
}

/**
 * Headline with its inline markup removed, for components that render plain text.
 */
export function stripInlineText(input: string | undefined): string {
  return (input ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?(?:strong|em)\s*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

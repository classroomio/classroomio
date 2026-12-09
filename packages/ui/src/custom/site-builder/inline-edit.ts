export type SiteInlineEditMode = 'inline' | 'rich';

/**
 * Blocks whose text can be edited in place on the canvas: the prop that holds it, whether it is a one-line headline
 * (`inline`) or rich text, and the element inside the block that shows it.
 */
export const SITE_INLINE_EDIT_TARGETS: Record<string, { prop: string; mode: SiteInlineEditMode; selector: string }> = {
  heading: { prop: 'title', mode: 'inline', selector: 'h1, h2, h3' },
  'rich-text': { prop: 'html', mode: 'rich', selector: 'p, ul, ol' }
};

const RICH_TAGS = new Set(['P', 'STRONG', 'EM', 'A', 'UL', 'OL', 'LI', 'BR']);
const TAG_ALIASES: Record<string, string> = { B: 'STRONG', I: 'EM' };
const INLINE_TAGS = new Set(['STRONG', 'EM']);

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replaceAll('"', '&quot;');
}

/**
 * Turns stored headline text, which may carry strong, em and br markup, into HTML for a contenteditable.
 */
export function inlineTextToHtml(text: string): string {
  const escaped = escapeHtml(text);

  return escaped.replace(/&lt;(\/?)(strong|em|br)\s*\/?&gt;/gi, (_match, slash: string, tag: string) =>
    tag.toLowerCase() === 'br' ? '<br>' : `<${slash}${tag.toLowerCase()}>`
  );
}

function visit(
  node: Node,
  allowed: (tag: string) => boolean,
  render: (tag: string, inner: string, node: Element) => string
): string {
  if (node.nodeType === 3) return escapeHtml(node.textContent ?? '');

  if (node.nodeType !== 1) return '';

  const element = node as Element;
  const tag = TAG_ALIASES[element.tagName] ?? element.tagName;
  const inner = Array.from(element.childNodes)
    .map((child) => visit(child, allowed, render))
    .join('');

  if (!allowed(tag)) return tag === 'DIV' ? `${inner}<br>` : inner;

  return render(tag, inner, element);
}

/**
 * Reads an edited headline back into the stored form: plain text with strong, em and br only.
 */
export function domToInlineText(root: Element): string {
  const html = Array.from(root.childNodes)
    .map((child) =>
      visit(
        child,
        (tag) => INLINE_TAGS.has(tag) || tag === 'BR',
        (tag, inner) => (tag === 'BR' ? '<br>' : `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`)
      )
    )
    .join('');

  return html
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .replace(/(<br>)+$/, '');
}

/**
 * Reads edited rich text back into the allowed subset: p, strong, em, a, ul, ol, li and br.
 */
export function domToRichHtml(root: Element): string {
  return Array.from(root.childNodes)
    .map((child) =>
      visit(
        child,
        (tag) => RICH_TAGS.has(tag),
        (tag, inner, element) => {
          const name = tag.toLowerCase();

          if (tag === 'BR') return '<br>';

          if (tag === 'A') {
            const href = element.getAttribute('href') ?? '';

            return href ? `<a href="${escapeAttribute(href)}">${inner}</a>` : inner;
          }

          return `<${name}>${inner}</${name}>`;
        }
      )
    )
    .join('');
}

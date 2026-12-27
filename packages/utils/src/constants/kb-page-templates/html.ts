/**
 * Builders for the note HTML a built-in template writes. They emit the markup the kb editor renders, so a template
 * looks the same in the picker preview and on the page it fills.
 */

export type KbTemplateCalloutStyle = 'info' | 'tip' | 'important' | 'warning' | 'highlight';

export function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function heading(level: 1 | 2 | 3, text: string) {
  return `<h${level}>${text}</h${level}>`;
}

export function paragraph(html: string) {
  return `<p>${html}</p>`;
}

export function tableOfContents() {
  return '<div data-type="table-of-contents"></div>';
}

export function callout(style: KbTemplateCalloutStyle, ...paragraphs: string[]) {
  const body = paragraphs.map(paragraph).join('');

  return `<div data-callout="${style}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body">${body}</div></div>`;
}

export function bulletList(items: string[]) {
  return `<ul>${items.map((item) => `<li><p>${item}</p></li>`).join('')}</ul>`;
}

export function numberedList(items: string[]) {
  return `<ol>${items.map((item) => `<li><p>${item}</p></li>`).join('')}</ol>`;
}

export function checklist(items: string[]) {
  const rows = items.map((item) => `<li data-type="taskItem" data-checked="false"><p>${item}</p></li>`).join('');

  return `<ul data-type="taskList">${rows}</ul>`;
}

export function table(headers: string[], rows: string[][]) {
  const headerRow = `<tr>${headers.map((cell) => `<th><p>${cell}</p></th>`).join('')}</tr>`;
  const bodyRows = rows.map((row) => `<tr>${row.map((cell) => `<td><p>${cell}</p></td>`).join('')}</tr>`).join('');

  return `<table><tbody>${headerRow}${bodyRows}</tbody></table>`;
}

export function codeBlock(language: string, source: string) {
  return `<pre><code class="language-${language}">${escapeHtml(source)}</code></pre>`;
}

export function quote(html: string) {
  return `<blockquote><p>${html}</p></blockquote>`;
}

export function link(href: string, text: string) {
  return `<a href="${escapeHtml(href)}">${text}</a>`;
}

export function divider() {
  return '<hr>';
}

export function page(...parts: string[]) {
  return parts.join('');
}

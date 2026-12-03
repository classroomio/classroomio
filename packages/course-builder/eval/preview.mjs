import * as cheerio from 'cheerio';

const SAFE_URL = /^(?:https?:|#)/i;

function escapeHtml(text) {
  return String(text ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
}

/** The URL escaped for a quoted attribute when it is http(s) or a fragment, otherwise `#`. */
function safeUrl(value) {
  const url = String(value ?? '').trim();

  return SAFE_URL.test(url) ? escapeHtml(url) : '#';
}

/** Generated HTML with every link or image whose URL is not http(s) or a fragment reduced to its text. */
function withSafeLinks(html) {
  const $ = cheerio.load(html, null, false);
  $('a').each((_, element) => {
    const link = $(element);
    if (!SAFE_URL.test((link.attr('href') ?? '').trim())) link.replaceWith(escapeHtml(link.text()));
  });
  $('img').each((_, element) => {
    const image = $(element);
    if (!SAFE_URL.test((image.attr('src') ?? '').trim())) image.replaceWith(escapeHtml(image.attr('alt') ?? ''));
  });

  return $.html();
}

function questionHtml(question) {
  const options = question.options
    .map((option) => `<li>${option.correct ? '<b>✓</b> ' : ''}${escapeHtml(option.label)}</li>`)
    .join('');
  const steps = (question.orderedSteps ?? []).map((step) => `<li>${escapeHtml(step)}</li>`).join('');
  const supports = question.supportBlockIds.map(escapeHtml).join(', ');

  return `<div class="q"><p><i>${escapeHtml(question.type)}, ${escapeHtml(question.bloom)}</i> ${escapeHtml(question.prompt)}</p>${options ? `<ul>${options}</ul>` : ''}${steps ? `<ol>${steps}</ol>` : ''}<p class="cite">supports: ${supports}</p></div>`;
}

function citesHtml(citations) {
  const links = citations
    .map((citation) => `<a href="${safeUrl(citation.pageUrl)}">${citation.blockIds.length} blocks</a>`)
    .join(' · ');

  return `<p class="cite">${links}</p>`;
}

function imageHtml(image) {
  return `<figure><img src="${safeUrl(image.url)}" alt="${escapeHtml(image.alt)}"><figcaption>${escapeHtml(image.alt)}</figcaption></figure>`;
}

function blockHtml(block) {
  switch (block.type) {
    case 'text':
      return `${withSafeLinks(block.html)}${citesHtml(block.citations)}`;
    case 'callout':
      return `<aside class="${escapeHtml(block.tone)}"><b>${escapeHtml(block.tone)}</b> ${withSafeLinks(block.html)}</aside>${citesHtml(block.citations)}`;
    case 'image':
      return imageHtml(block);
    case 'video':
      return `<p>▶ <a href="${safeUrl(block.url)}">${escapeHtml(block.title)}</a> (${escapeHtml(block.provider)})</p>`;
    case 'block':
      return `<section class="block"><b>${escapeHtml(block.blockType)}</b><pre>${escapeHtml(JSON.stringify(block.input, null, 2))}</pre>${(block.images ?? []).map(imageHtml).join('')}</section>${citesHtml(block.citations)}`;
    default:
      return `<p class="cite">unknown block type ${escapeHtml(block.type)}</p>`;
  }
}

/** Renders a package course as one HTML page to read, with citations, checks, final quiz and practice tasks. */
export function courseHtml(course) {
  return `<!doctype html><meta charset="utf-8"><title>${escapeHtml(course.title)}</title>
<style>body{font:16px/1.5 system-ui;max-width:820px;margin:2rem auto;padding:0 1rem}img{max-width:100%}.cite{font-size:12px;color:#777}aside{background:#f4f6fb;padding:.5rem 1rem;border-left:4px solid #88a}.q{border-top:1px solid #ddd}.block{border:1px dashed #aab;padding:.5rem 1rem}pre{white-space:pre-wrap;font-size:13px}</style>
<h1>${escapeHtml(course.title)}</h1><p>${escapeHtml(course.description)}</p><ul>${course.outcomes.map((outcome) => `<li>${escapeHtml(outcome)}</li>`).join('')}</ul>
${course.sections
  .map(
    (section) =>
      `<h2>${escapeHtml(section.title)}</h2>${section.lessons.map((lesson) => `<h3>${escapeHtml(lesson.title)}</h3>${lesson.blocks.map(blockHtml).join('\n')}`).join('\n')}<h3>Check</h3>${section.check.map(questionHtml).join('')}`
  )
  .join('\n')}
<h2>Final quiz</h2>${course.finalQuiz.map(questionHtml).join('')}
<h2>Practice</h2>${course.practiceTasks.map(questionHtml).join('')}`;
}

/*
 * Renders page blocks. Text blocks (p, headings, lists, to-dos, quote, callout, code) are the
 * rich text a lesson's note block already stores. Video, slides, document and image are the
 * existing lesson block types, unchanged. "course" is the one new block type.
 */

function defaultBlocks(page) {
  return [
    {
      t: 'p',
      html: `This page is the short, current answer for <b>${escapeHtml(page.title.toLowerCase())}</b>. Keep it to what a reader needs today; link to deeper pages for the rest.`
    },
    { t: 'h2', text: 'What to do' },
    {
      t: 'ul',
      items: [
        'Start with the step most people need.',
        'Add the exceptions after.',
        'Link the form or tool they will use.'
      ]
    }
  ];
}

function mediaHtml(block) {
  if (block.empty) {
    const labels = {
      video: ['Upload', 'Record', 'Media library'],
      slides: ['Build slides', 'Upload a deck'],
      document: ['Upload a file', 'Media library'],
      image: ['Upload', 'Media library']
    };
    const buttons = labels[block.t]
      .map((label) => `<button class="btn secondary sm" data-fill>${label}</button>`)
      .join('');
    return `<div class="media" contenteditable="false"><div class="media-stage light" style="aspect-ratio:auto;padding:28px 0;gap:10px">${icon(blockIcon(block.t), 20)}<div style="display:flex;gap:6px">${buttons}</div></div></div>`;
  }

  if (block.t === 'video') {
    return `<div class="media" contenteditable="false">
      <div class="media-stage"><span class="play">${icon('play', 20)}</span><span class="counter">${block.duration}</span></div>
      <div class="media-foot">${icon('video', 14)}<span class="name">${escapeHtml(block.title)}</span><span class="spacer"></span><span>Transcript</span><span class="faint">·</span><span>Summary</span></div>
    </div>`;
  }

  if (block.t === 'slides') {
    return `<div class="media" contenteditable="false">
      <div class="media-stage light"><div class="slide-mock"><div class="l1">${escapeHtml(block.title)}</div><div class="bar" style="width:90%"></div><div class="bar" style="width:70%"></div><div class="bar" style="width:80%"></div></div><span class="counter">1 / ${block.count}</span></div>
      <div class="media-foot">${icon('slides', 14)}<span class="name">${escapeHtml(block.title)}</span><span class="spacer"></span><span>${block.count} slides</span></div>
    </div>`;
  }

  if (block.t === 'document') {
    return `<div class="media file" contenteditable="false"><span class="file-ic">PDF</span><div><div class="name">${escapeHtml(block.name)}</div><div class="muted">${block.meta}</div></div><button class="btn secondary sm">Open</button></div>`;
  }

  if (block.t === 'image') {
    return `<div class="caption-wrap" contenteditable="false"><div class="media"><div class="media-stage light"><div class="img-mock"><span class="pin">${icon('zap', 14)}</span></div></div></div><div class="caption">${escapeHtml(block.caption)}</div></div>`;
  }

  if (block.t === 'course') {
    const course = COURSES[block.course];
    return `<div class="media file" contenteditable="false"><span class="file-ic">${icon('book', 16)}</span><div><div class="name">${escapeHtml(course.title)}</div><div class="muted">Course · ${course.lessons} lessons</div></div><button class="btn secondary sm">Open course</button></div>`;
  }

  return '';
}

function blockIcon(type) {
  return { video: 'video', slides: 'slides', document: 'document', image: 'image', course: 'book' }[type] || 'text';
}

/** Returns the inner HTML of one block. `editable` adds contenteditable to text. */
function blockInner(block, editable) {
  const ce = editable ? 'contenteditable="true"' : '';
  switch (block.t) {
    case 'p':
      return `<div class="ce" ${ce} data-ph="Type '/' for blocks">${block.html}</div>`;
    case 'h2':
      return `<h2 class="ce" ${ce} data-ph="Heading" id="${slugify(block.text)}">${escapeHtml(block.text)}</h2>`;
    case 'h3':
      return `<h3 class="ce" ${ce} data-ph="Subheading">${escapeHtml(block.text)}</h3>`;
    case 'ul':
    case 'ol':
      return `<${block.t} class="ce" ${ce}>${block.items.map((item) => `<li>${item}</li>`).join('')}</${block.t}>`;
    case 'todo':
      return block.items
        .map(
          (item, index) =>
            `<div class="todo-item ${item.done ? 'done' : ''}" data-ti="${index}"><button class="box" contenteditable="false" tabindex="-1">${item.done ? icon('check', 11) : ''}</button><div class="t ce" ${ce} data-ph="To-do">${item.text}</div></div>`
        )
        .join('');
    case 'callout':
      return `<div class="callout">${icon('alert', 16)}<div class="ce" ${ce} data-ph="Callout">${block.html}</div></div>`;
    case 'quote':
      return `<blockquote class="ce" ${ce} data-ph="Quote">${block.html}</blockquote>`;
    case 'code':
      return `<pre class="ce" ${ce} spellcheck="false">${escapeHtml(block.text)}</pre>`;
    case 'divider':
      return '<hr />';
    default:
      return mediaHtml(block);
  }
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

const SLASH_ITEMS = [
  { sec: 'Basic', t: 'p', label: 'Text', ic: 'text', keys: 'text paragraph' },
  { sec: 'Basic', t: 'h2', label: 'Heading', ic: 'heading', keys: 'heading h2 title', hint: '##' },
  { sec: 'Basic', t: 'h3', label: 'Subheading', ic: 'heading', keys: 'subheading h3', hint: '###' },
  { sec: 'Basic', t: 'ul', label: 'Bulleted list', ic: 'list', keys: 'bullet list ul', hint: '-' },
  { sec: 'Basic', t: 'ol', label: 'Numbered list', ic: 'listOrdered', keys: 'numbered ordered list steps', hint: '1.' },
  { sec: 'Basic', t: 'todo', label: 'Checklist', ic: 'todo', keys: 'todo checklist task', hint: '[]' },
  { sec: 'Basic', t: 'callout', label: 'Callout', ic: 'callout', keys: 'callout warning note' },
  { sec: 'Basic', t: 'quote', label: 'Quote', ic: 'quote', keys: 'quote', hint: '>' },
  { sec: 'Basic', t: 'code', label: 'Code', ic: 'terminal', keys: 'code snippet', hint: '```' },
  { sec: 'Basic', t: 'divider', label: 'Divider', ic: 'divider', keys: 'divider line hr', hint: '---' },
  {
    sec: 'Media',
    t: 'video',
    label: 'Video',
    ic: 'video',
    keys: 'video upload record',
    sub: 'Upload or record, with transcript'
  },
  {
    sec: 'Media',
    t: 'slides',
    label: 'Slides',
    ic: 'slides',
    keys: 'slides deck presentation',
    sub: 'Build or upload a deck'
  },
  {
    sec: 'Media',
    t: 'document',
    label: 'Document',
    ic: 'document',
    keys: 'document pdf file word',
    sub: 'PDF, Word or PowerPoint'
  },
  { sec: 'Media', t: 'image', label: 'Image', ic: 'image', keys: 'image picture photo screenshot' },
  {
    sec: 'ClassroomIO',
    t: 'course',
    label: 'Course',
    ic: 'book',
    keys: 'course lesson learn',
    sub: 'Point readers to a course'
  }
];

function newBlock(type) {
  const empty = {
    p: { html: '' },
    h2: { text: '' },
    h3: { text: '' },
    ul: { items: [''] },
    ol: { items: [''] },
    todo: { items: [{ text: '', done: false }] },
    callout: { html: '' },
    quote: { html: '' },
    code: { text: '' },
    divider: {},
    course: { course: 'safety' }
  }[type];
  return { t: type, ...(empty || { empty: true }) };
}

Object.assign(ICON_PATHS, {
  comment: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  review:
    '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  userPlus:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>'
});

const TEAM = [
  { id: 'u1', name: 'Ellena Okpani', role: 'Org admin', color: 'oklch(0.55 0.2 265)' },
  { id: 'u2', name: 'Ada Obi', role: 'Tutor', color: 'oklch(0.6 0.15 160)' },
  { id: 'u3', name: 'Tunde Bello', role: 'Tutor', color: 'oklch(0.62 0.17 40)' },
  { id: 'u4', name: 'Sam Reyes', role: 'Tutor', color: 'oklch(0.58 0.16 320)' }
];

const L1_BEFORE = [
  'Pricing is the fastest lever a business has. A one percent price improvement lifts profit far more than a one percent cost cut.',
  'Yet most founders guess their price in an afternoon and never look at it again. In this lesson we will build a simple process to set it with evidence.',
  'We will cover three methods: cost-plus, competitor-based and value-based pricing. By the end you will know which one fits your product.'
];
const L1_AFTER = [
  'Pricing is the fastest lever a business has. A one percent price improvement lifts operating profit by about 8 percent, far more than a one percent cost cut (McKinsey, 2003).',
  L1_BEFORE[1],
  L1_BEFORE[2]
];
const L2_BEFORE = [
  'Value-based pricing starts with the customer, not with your costs. Ask what the result is worth to them, then price a fraction of it.',
  'Interview five customers this week and write down the problem they would pay most to remove.'
];
const L2_AFTER = [
  L2_BEFORE[0],
  'For example, if your tool saves a team $20,000 a year, a price of $2,000 is an easy yes.',
  L2_BEFORE[1]
];
const E1_PARAS = ['Answer the questions below to check your understanding.'];

const ITEMS = [
  { id: 'l1', kind: 'Lesson', section: 'Pricing basics', title: 'Why pricing matters', video: true },
  { id: 'l2', kind: 'Lesson', section: 'Pricing basics', title: 'Value-based pricing' },
  { id: 'e1', kind: 'Exercise', section: 'Practice', title: 'Quiz: pick a price' }
];

const COURSE_TITLE = 'Pricing Strategy 101';

const STATUS = {
  draft: { label: 'Draft', cls: 'badge-muted' },
  review: { label: 'In review', cls: 'badge-secondary' },
  changes: { label: 'Changes requested', cls: 'badge-secondary' },
  approved: { label: 'Approved', cls: 'badge-success-soft' }
};

const REVIEWER_LABEL = { pending: 'Waiting', approved: 'Approved', changes: 'Changes requested' };

function seedInProgress() {
  return {
    requester: 'u1',
    reviewers: [
      { id: 'u2', status: 'approved' },
      { id: 'u3', status: 'changes' }
    ],
    versions: {
      l1: [
        { t: 0, paras: L1_BEFORE },
        { t: 8, paras: L1_AFTER }
      ],
      l2: [
        { t: 0, paras: L2_BEFORE },
        { t: 3, paras: L2_AFTER }
      ],
      e1: [{ t: 0, paras: E1_PARAS }]
    },
    threads: {
      a1: {
        itemId: 'l2',
        quote: 'then price a fraction of it',
        status: 'resolved',
        resolvedBy: 'u1',
        comments: [
          { author: 'u2', body: 'Could we add a worked example here?', when: '4h ago' },
          { author: 'u1', body: 'Added one in the next paragraph.', when: '3h ago' }
        ]
      },
      b1: {
        itemId: 'l1',
        quote: 'A one percent price improvement lifts profit far more than a one percent cost cut.',
        status: 'resolved',
        resolvedBy: 'u1',
        comments: [
          { author: 'u3', body: 'Can we cite a source? Learners will ask where this comes from.', when: '1h ago' },
          { author: 'u1', body: 'Added the McKinsey figure and the source.', when: '20m ago' }
        ]
      },
      b2: {
        itemId: 'l1',
        quote: 'We will cover three methods: cost-plus, competitor-based and value-based pricing.',
        status: 'open',
        comments: [
          {
            author: 'u3',
            body: 'Only value-based gets a full lesson. Should we say that here so nobody expects more?',
            when: '1h ago'
          },
          {
            author: 'u1',
            body: 'Competitor-based gets its own lesson next week. Are you OK shipping as is?',
            when: '20m ago'
          }
        ]
      }
    },
    events: [
      { t: 1, when: 'Yesterday', type: 'requested', by: 'u1', who: ['u2', 'u3'] },
      { t: 2, when: '4h ago', type: 'thread', by: 'u2', threadId: 'a1' },
      { t: 3, when: '3h ago', type: 'edit', by: 'u1', items: ['l2'] },
      {
        t: 4,
        when: '3h ago',
        type: 'review',
        by: 'u2',
        verdict: 'approved',
        note: 'Reads well. Thanks for adding the example.'
      },
      { t: 5, when: '1h ago', type: 'thread', by: 'u3', threadId: 'b1' },
      { t: 6, when: '1h ago', type: 'thread', by: 'u3', threadId: 'b2' },
      {
        t: 7,
        when: '1h ago',
        type: 'review',
        by: 'u3',
        verdict: 'changes',
        note: 'Two things in "Why pricing matters" before we ship.'
      },
      { t: 8, when: '20m ago', type: 'edit', by: 'u1', items: ['l1'] }
    ]
  };
}

function seedNew() {
  return {
    requester: null,
    reviewers: [],
    versions: {
      l1: [{ t: 0, paras: L1_AFTER }],
      l2: [{ t: 0, paras: L2_AFTER }],
      e1: [{ t: 0, paras: E1_PARAS }]
    },
    threads: {},
    events: []
  };
}

function freshState(scenario = 'progress') {
  return {
    scenario,
    viewer: 'u1',
    view: 'review',
    tab: 'activity',
    range: null,
    published: false,
    expanded: null,
    pop: null,
    picked: [],
    verdict: 'approved',
    clock: 100,
    selection: null,
    ...(scenario === 'progress' ? seedInProgress() : seedNew())
  };
}

let state = freshState();
const drafts = {};
let threadSeq = 1;

const $ = (id) => document.getElementById(id);
const esc = (text) =>
  String(text).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const member = (id) => TEAM.find((person) => person.id === id);
const firstName = (id) => member(id).name.split(' ')[0];
const item = (id) => ITEMS.find((entry) => entry.id === id);
const initialsOf = (name) =>
  name
    .split(' ')
    .map((word) => word[0])
    .join('');
const avatar = (id) =>
  `<span class="avatar rv-avatar" style="background:${member(id).color}">${initialsOf(member(id).name)}</span>`;
const nameList = (ids) => {
  const names = ids.map(firstName);
  if (names.length < 2) return names.join('');

  return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
};
const isMe = (id) => id === state.viewer;
const who = (id) => (isMe(id) ? 'You' : firstName(id));
const whoLower = (id) => (isMe(id) ? 'you' : firstName(id));

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.hidden = true), 2600);
}

function addEvent(event) {
  state.clock += 1;
  state.events.push({ t: state.clock, when: 'just now', ...event });
}

/* ------------------------------------------------------------ derived state */

function reviewStatus() {
  const reviewers = state.reviewers;
  if (!state.requester && !reviewers.length) return 'draft';
  if (reviewers.some((reviewer) => reviewer.status === 'changes')) return 'changes';
  if (!reviewers.length || reviewers.some((reviewer) => reviewer.status === 'pending')) return 'review';

  return 'approved';
}

const isRequester = () => state.viewer === state.requester;
const myReviewer = () => state.reviewers.find((reviewer) => reviewer.id === state.viewer);
const currentParas = (itemId) => state.versions[itemId][state.versions[itemId].length - 1].paras;

function parasAt(itemId, t) {
  const versions = state.versions[itemId].filter((version) => version.t <= t);

  return versions[versions.length - 1].paras;
}

function lastReviewTime(userId) {
  const reviews = state.events.filter((event) => event.type === 'review' && event.by === userId);

  return reviews.length ? reviews[reviews.length - 1].t : null;
}

function requestTime() {
  const requests = state.events.filter((event) => event.type === 'requested');

  return requests.length ? requests[0].t : null;
}

function rangeOptions() {
  const options = [];
  const mine = lastReviewTime(state.viewer);
  if (mine !== null) options.push({ key: 'last', label: 'Since your last review', t: mine });
  const requested = requestTime();
  if (requested !== null) options.push({ key: 'request', label: 'Since review was requested', t: requested });

  return options;
}

function activeRange() {
  const options = rangeOptions();

  return options.find((option) => option.key === state.range) || options[0] || null;
}

function changedItems(since) {
  if (!since) return [];

  return ITEMS.filter((entry) => parasAt(entry.id, since.t).join('\n') !== currentParas(entry.id).join('\n'));
}

function lastEdit(itemId, since) {
  const edits = state.events.filter(
    (event) => event.type === 'edit' && event.items.includes(itemId) && event.t > since.t
  );

  return edits.length ? edits[edits.length - 1] : null;
}

/* ------------------------------------------------------------------- header */

function renderHeader() {
  const here = state.view === 'review' ? 'Review' : 'Content';
  const publishBadge = state.published
    ? '<span class="badge badge-success-soft here-badge">Published</span>'
    : '<span class="badge badge-muted here-badge">Unpublished</span>';
  $('head').innerHTML = `
    <button class="btn-ghost-icon" data-act="toggle-sidebar" aria-label="Toggle sidebar">${icon('panel')}</button>
    <span class="vsep"></span>
    <span class="here">${here}</span>
    ${publishBadge}
    <span class="grow"></span>
    <span class="btn btn-sm btn-assistant">${icon('sparkles')}<span class="assistant-label">Assistant</span></span>
    <span class="site-btn" style="display:inline-flex">
      <button class="btn btn-outline btn-sm" style="border-top-right-radius:0;border-bottom-right-radius:0">${icon('external')}View course site</button>
      <button class="btn btn-outline btn-sm btn-icon-sm" aria-label="More" style="border-top-left-radius:0;border-bottom-left-radius:0;border-left:0">${icon('more')}</button>
    </span>`;
}

/* ------------------------------------------------------------------ sidebar */

function renderSidebar() {
  const sections = [...new Set(ITEMS.map((entry) => entry.section))];
  const tree = sections
    .map((section) => {
      const rows = ITEMS.filter((entry) => entry.section === section)
        .map((entry) => {
          const type = entry.kind.toLowerCase();
          return `<li><a class="cs-row ${entry.id === state.view ? 'active' : ''}" href="#" data-go="${entry.id}">${icon(type, 14, `class="${type}-icon"`)}<span class="title">${esc(entry.title)}</span></a></li>`;
        })
        .join('');
      return `<li><div class="sec">${esc(section)}</div><ul style="list-style:none;margin:0;padding:0">${rows}</ul></li>`;
    })
    .join('');
  const lessons = ITEMS.filter((entry) => entry.kind === 'Lesson').length;
  const exercises = ITEMS.filter((entry) => entry.kind === 'Exercise').length;
  const onReview = state.view === 'review';
  $('side').innerHTML = `
    <a class="cs-course" href="#"><span class="cs-ring" style="display:grid;place-items:center;width:24px;height:24px;border-radius:6px;background:var(--secondary);font-size:11px;font-weight:600">PS</span>
      <span style="min-width:0"><span class="t" style="display:block">${COURSE_TITLE}</span></span></a>
    <div class="cs-side-scroll">
      <a class="cs-nav" href="#">${icon('arrowLeft')}<span>Exit course</span></a>
      <a class="cs-nav" href="#">${icon('newsFeed')}<span>News Feed</span></a>
      <a class="cs-nav ${onReview ? '' : 'active'}" href="#" data-go="l1">${icon('content')}<span>Content</span>
        <span class="tail"><span class="cs-pills"><span class="cs-pill">${icon('lesson', 11, 'style="color:var(--lesson)"')}${lessons}</span><span class="cs-pill">${icon('exercise', 11, 'style="color:var(--exercise)"')}${exercises}</span></span>${icon('chevronDown', 14, 'style="color:var(--muted-foreground)"')}</span>
      </a>
      <ul class="cs-tree">${tree}</ul>
      <a class="cs-nav ${onReview ? 'active' : ''}" href="#" data-go="review" data-testid="course-nav-review">${icon('review')}<span>Review</span></a>
      <a class="cs-nav" href="#">${icon('chart')}<span>Analytics</span></a>
      <a class="cs-nav" href="#">${icon('exercise')}<span>Submissions</span></a>
      <a class="cs-nav" href="#">${icon('newsFeed')}<span>People</span></a>
      <a class="cs-nav" href="#">${icon('certificates')}<span>Certificates</span></a>
      <a class="cs-nav" href="#">${icon('settings')}<span>Settings</span></a>
    </div>
    <div class="cs-side-foot"><div class="cs-powered">Powered by <b>ClassroomIO</b></div></div>`;
}

/* -------------------------------------------------------------- lesson page */

function highlighted(itemId, text) {
  let html = esc(text);
  Object.entries(state.threads).forEach(([id, thread]) => {
    if (thread.itemId !== itemId || thread.status !== 'open' || !text.includes(thread.quote)) return;

    const quote = esc(thread.quote);
    html = html.replace(quote, `<mark class="hl" data-thread="${id}" title="Open in Review">${quote}</mark>`);
  });
  return html;
}

function selectionComposer() {
  const selection = state.selection;
  if (!selection) return '';

  return `<div class="sel-pop pop" style="left:${selection.x}px;top:${selection.y}px" role="dialog" aria-label="Comment on selection">
    <blockquote class="rv-quote">${esc(selection.quote)}</blockquote>
    <textarea class="textarea" data-key="selection" rows="2" placeholder="Add a comment">${esc(drafts.selection || '')}</textarea>
    <div class="row-end"><button class="btn btn-outline btn-sm" data-act="cancel-selection">Cancel</button><button class="btn btn-primary btn-sm" data-act="post-selection">Comment</button></div>
  </div>`;
}

function renderLesson() {
  const entry = item(state.view);
  const paras = currentParas(entry.id)
    .map((text) => `<p>${highlighted(entry.id, text)}</p>`)
    .join('');
  const blockHead = (label) =>
    `<div class="blk-head"><span class="blk-grip" aria-hidden="true">${icon('grip', 14)}</span><span class="blk-label">${label}</span><span class="grow"></span><button class="btn-ghost-icon" type="button" tabindex="-1" aria-label="More options">${icon('more', 16)}</button></div>`;
  const toolIcon = (name, label) =>
    `<button class="tb-btn" type="button" tabindex="-1" aria-label="${label}" title="${label}">${icon(name, 16)}</button>`;
  const toolbar = `<div class="blk-toolbar" role="toolbar" aria-label="Text formatting">
      ${toolIcon('undo', 'Undo')}${toolIcon('redo', 'Redo')}<span class="tb-sep"></span>
      ${toolIcon('link', 'Link')}${toolIcon('bold', 'Bold')}${toolIcon('italic', 'Italic')}${toolIcon('underline', 'Underline')}${toolIcon('quote', 'Quote')}${toolIcon('list', 'Bulleted list')}${toolIcon('listOrdered', 'Numbered list')}
      <span class="grow"></span></div>`;
  const video = entry.video
    ? `<section class="blk blk-video" aria-label="Video block">${blockHead('Video')}<div class="blk-card"><section class="video">
        <div class="video-frame"><span class="play" aria-hidden="true">${icon('play', 18)}</span><span class="video-time">00:00 / 05:12</span></div>
        <div class="timeline"><div class="track"></div></div></section></div></section>`
    : '';
  $('page').innerHTML = `
    <div class="ed-head">
      <h1 class="ed-title">${esc(entry.title)}</h1>
      <div class="ed-actions">
        <span class="ed-saved">Saved</span>
        <button class="btn btn-secondary btn-icon-sm" type="button" aria-label="Settings" title="Settings">${icon('settings')}</button>
        <div class="ed-mode" role="group" aria-label="Mode"><button type="button" tabindex="-1">${icon('eye', 14)}Preview</button><button type="button" tabindex="-1" aria-pressed="true">${icon('pencil', 14)}Edit</button></div>
      </div>
    </div>
    <div class="ed-col">
      <section class="blk" aria-label="Note block">${blockHead('Note')}<div class="blk-card">${toolbar}<div class="doc" id="doc">${paras}</div></div></section>
      ${video}
      <div class="add-bar" aria-hidden="true"><span class="ab-ai">${icon('sparkles', 14)}Ask AI</span><span class="ab-sep"></span>
        <span>${icon('note', 16)}Note</span><span>${icon('video', 16)}Video</span><span>${icon('slides', 16)}Slides</span><span>${icon('document', 16)}Document</span><span>${icon('image', 16)}Image</span></div>
    </div>
    ${selectionComposer()}`;
}

/* -------------------------------------------------------------- review page */

function nextStepText(status) {
  const reviewer = myReviewer();
  const waiting = state.reviewers.filter((entry) => entry.status === 'pending').map((entry) => entry.id);
  const asked = state.reviewers.map((entry) => entry.id);

  if (status === 'draft') return 'Nobody has been asked to review this course.';
  if (isRequester()) {
    if (state.published) return 'This course is published.';
    if (status === 'changes') {
      const blockers = state.reviewers.filter((entry) => entry.status === 'changes').map((entry) => entry.id);
      return `${nameList(blockers)} requested changes. When you have dealt with them, ask ${nameList(blockers)} to review again.`;
    }
    if (status === 'approved') return 'Everyone approved. The course is ready to publish.';
    if (waiting.length) return `Waiting on ${nameList(waiting)}.`;

    return 'Ask a teammate to review.';
  }

  if (reviewer && reviewer.status === 'pending') {
    const lastReview = lastReviewTime(state.viewer);
    if (lastReview === null) return `${firstName(state.requester)} asked you to review this course.`;

    const changed = changedItems({ t: lastReview }).length;
    const summary = changed
      ? `${changed} ${changed === 1 ? 'lesson' : 'lessons'} changed since your last review.`
      : 'Nothing changed since your last review.';
    return `${firstName(state.requester)} asked you to review again. ${summary}`;
  }
  if (reviewer && reviewer.status === 'approved') return 'You approved this course.';
  if (reviewer && reviewer.status === 'changes') return 'You requested changes.';
  if (asked.length) return `${firstName(state.requester)} asked ${nameList(asked)} to review.`;

  return 'Nobody has been asked to review this course.';
}

function primaryAction(status) {
  if (status === 'draft') return { act: 'open-request', label: 'Request review', pop: 'request' };
  if (isRequester()) {
    if (state.published) return null;
    if (status === 'approved') return { act: 'publish', label: 'Publish' };

    return { act: 'open-request', label: 'Request review', pop: 'request' };
  }

  return { act: 'open-submit', label: 'Submit review', pop: 'submit' };
}

function requestPop() {
  const options = TEAM.filter((person) => !isMe(person.id))
    .map((person) => {
      const picked = state.picked.includes(person.id);
      const reviewer = state.reviewers.find((entry) => entry.id === person.id);
      const status = reviewer ? REVIEWER_LABEL[reviewer.status] : '';
      const locked = Boolean(reviewer && reviewer.status === 'pending');
      return `<button class="fo" role="menuitemcheckbox" aria-checked="${picked || locked}" data-act="pick" data-id="${person.id}" ${locked ? 'disabled' : ''}>
        <span class="cbx">${picked || locked ? icon('check', 12) : ''}</span>${avatar(person.id)}<span>${esc(person.name)}</span><span class="fo-status">${status}</span></button>`;
    })
    .join('');
  return `<div class="rv-pop pop" role="dialog" aria-label="Request review">
    <p class="pop-title">Request review</p>
    <p class="pop-desc">They get a notification and an email.</p>
    <div class="pop-options">${options}</div>
    <div class="row-end"><button class="btn btn-primary btn-sm" data-act="send-request" ${state.picked.length ? '' : 'disabled'}>Send request</button></div>
  </div>`;
}

function submitPop() {
  const radio = (value, label, desc) =>
    `<button class="rv-radio" role="radio" aria-checked="${state.verdict === value}" data-act="verdict" data-v="${value}"><span class="rv-dot"></span><span><span class="rv-radio-label">${label}</span><span class="rv-radio-desc">${desc}</span></span></button>`;
  return `<div class="rv-pop pop" role="dialog" aria-label="Submit review">
    <p class="pop-title">Submit review</p>
    <textarea class="textarea" data-key="reviewNote" rows="3" placeholder="Leave a note (optional)">${esc(drafts.reviewNote || '')}</textarea>
    <div class="rv-radios" role="radiogroup" aria-label="Verdict">
      ${radio('approved', 'Approve', 'Ready to publish.')}
      ${radio('changes', 'Request changes', 'Needs fixing before it is published.')}
    </div>
    <div class="row-end"><button class="btn btn-primary btn-sm" data-act="submit-review">Submit review</button></div>
  </div>`;
}

function morePop(status) {
  const items = [
    `<button class="menu-item" data-act="toast" data-msg="Link copied">${icon('link', 14)}Copy link</button>`
  ];
  if (!isRequester() && status !== 'draft')
    items.push(`<button class="menu-item" data-act="open-request-any">${icon('userPlus', 14)}Request review</button>`);
  if (!state.published && status !== 'approved')
    items.push(`<button class="menu-item" data-act="publish">${icon('globe', 14)}Publish course</button>`);
  if (isRequester() && status !== 'draft')
    items.push(`<button class="menu-item" data-act="mark-draft">${icon('pencil', 14)}Mark as draft</button>`);

  return `<div class="menu pop" role="menu">${items.join('')}</div>`;
}

function threadCard(threadId) {
  const thread = state.threads[threadId];
  const expanded = state.expanded === threadId;
  const resolved = thread.status === 'resolved';
  const [first, ...replies] = thread.comments;
  const replyHtml = expanded
    ? replies
        .map(
          (comment) =>
            `<div class="rv-reply">${avatar(comment.author)}<div class="rv-reply-main"><div class="rv-meta"><b>${esc(member(comment.author).name)}</b><span>${comment.when}</span></div><p>${esc(comment.body)}</p></div></div>`
        )
        .join('')
    : '';
  const replyCount = replies.length ? `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}` : 'Reply';
  const footer = expanded
    ? `<div class="rv-thread-foot">
        <textarea class="textarea" data-key="reply:${threadId}" rows="1" placeholder="Reply">${esc(drafts['reply:' + threadId] || '')}</textarea>
        <div class="row-end">
          <button class="btn btn-outline btn-sm" data-act="${resolved ? 'reopen' : 'resolve'}" data-thread="${threadId}">${resolved ? 'Reopen' : 'Resolve'}</button>
          <button class="btn btn-primary btn-sm" data-act="reply" data-thread="${threadId}">Reply</button>
        </div>
      </div>`
    : `<button class="rv-thread-toggle" data-act="expand" data-thread="${threadId}">${replyCount}${resolved ? ` · Resolved by ${esc(whoLower(thread.resolvedBy))}` : ''}</button>`;
  const lesson = thread.itemId
    ? `<button class="rv-lesson" data-act="open-in-lesson" data-thread="${threadId}">${esc(item(thread.itemId).title)}</button>`
    : '';

  return `<div class="rv-card ${resolved && !expanded ? 'is-resolved' : ''}" id="thread-${threadId}">
    ${lesson}
    ${thread.quote ? `<blockquote class="rv-quote">${esc(thread.quote)}</blockquote>` : ''}
    <p class="rv-body">${esc(first.body)}</p>
    ${replyHtml}
    ${footer}
  </div>`;
}

function eventHtml(event) {
  const by = `<b>${esc(who(event.by))}</b>`;
  let line = '';
  let body = '';
  if (event.type === 'requested') line = `${by} asked ${esc(nameList(event.who))} to review`;
  if (event.type === 'rerequested') line = `${by} asked ${esc(nameList(event.who))} to review again`;
  if (event.type === 'thread') {
    line = `${by} commented`;
    body = threadCard(event.threadId);
  }
  if (event.type === 'review') {
    line = `${by} ${event.verdict === 'approved' ? 'approved' : 'requested changes'}`;
    if (event.note) body = `<div class="rv-card"><p class="rv-body">${esc(event.note)}</p></div>`;
  }
  if (event.type === 'edit') {
    const titles = event.items.map((id) => item(id).title).join(', ');
    line = `${by} edited ${esc(titles)} · <button class="link-btn" data-act="view-changes">View changes</button>`;
  }
  if (event.type === 'draft') line = `${by} marked the course as draft`;
  if (event.type === 'published') line = `${by} published the course`;

  return `<li class="rv-event">${avatar(event.by)}<div class="rv-event-main"><div class="rv-line"><span>${line}</span><span class="rv-when">${event.when}</span></div>${body}</div></li>`;
}

function activityTab() {
  return `<ol class="rv-timeline">${state.events.map(eventHtml).join('')}</ol>
    <div class="rv-compose">
      ${avatar(state.viewer)}
      <div class="rv-compose-main">
        <textarea class="textarea" data-key="general" rows="2" placeholder="Leave a comment">${esc(drafts.general || '')}</textarea>
        <div class="row-end"><button class="btn btn-outline btn-sm" data-act="post-general">Comment</button></div>
      </div>
    </div>`;
}

function wordDiff(before, after) {
  const from = before.match(/\S+\s*/g) || [];
  const to = after.match(/\S+\s*/g) || [];
  const same = (a, b) => a.trim() === b.trim();
  const table = Array.from({ length: from.length + 1 }, () => new Array(to.length + 1).fill(0));
  for (let i = from.length - 1; i >= 0; i--) {
    for (let j = to.length - 1; j >= 0; j--) {
      table[i][j] = same(from[i], to[j]) ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  let html = '';
  let i = 0;
  let j = 0;
  while (i < from.length || j < to.length) {
    if (i < from.length && j < to.length && same(from[i], to[j])) {
      html += esc(to[j]);
      i++;
      j++;
    } else if (j < to.length && (i === from.length || table[i][j + 1] >= table[i + 1][j])) {
      html += `<ins>${esc(to[j])}</ins>`;
      j++;
    } else {
      html += `<del>${esc(from[i])}</del>`;
      i++;
    }
  }
  return html.replaceAll('</ins><ins>', '').replaceAll('</del><del>', '');
}

function paragraphDiff(before, after) {
  const rows = [];
  let unchanged = 0;
  const flush = () => {
    if (unchanged)
      rows.push(`<p class="rv-unchanged">${unchanged} unchanged ${unchanged === 1 ? 'paragraph' : 'paragraphs'}</p>`);
    unchanged = 0;
  };
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      unchanged++;
      i++;
      j++;
    } else if (j < after.length && !before.includes(after[j]) && (i >= before.length || after.includes(before[i]))) {
      flush();
      rows.push(`<p><ins>${esc(after[j])}</ins></p>`);
      j++;
    } else if (i < before.length && !after.includes(before[i]) && (j >= after.length || before.includes(after[j]))) {
      flush();
      rows.push(`<p><del>${esc(before[i])}</del></p>`);
      i++;
    } else {
      flush();
      rows.push(`<p>${wordDiff(before[i] || '', after[j] || '')}</p>`);
      i++;
      j++;
    }
  }
  flush();
  return rows.join('');
}

function changesTab() {
  const range = activeRange();
  if (!range) return '<p class="rv-empty-line">Changes show here once a review has been requested.</p>';

  const options = rangeOptions();
  const menu =
    state.pop === 'range'
      ? `<div class="menu pop menu-start" role="menu">${options
          .map(
            (option) =>
              `<button class="menu-item" data-act="range" data-range="${option.key}">${option.key === range.key ? icon('check', 14) : '<span class="menu-gap"></span>'}${option.label}</button>`
          )
          .join('')}</div>`
      : '';
  const picker =
    options.length > 1
      ? `<div class="pop-host"><button class="btn btn-outline btn-sm" data-act="pop" data-pop="range">${range.label}${icon('chevDown', 14)}</button>${menu}</div>`
      : `<span class="rv-range-label">${range.label}</span>`;
  const changed = changedItems(range);
  const cards = changed
    .map((entry) => {
      const edit = lastEdit(entry.id, range);
      return `<section class="rv-card rv-diff" id="diff-${entry.id}">
        <div class="rv-diff-head"><div><p class="rv-diff-title">${esc(entry.title)}</p>${edit ? `<p class="rv-diff-sub">Edited by ${esc(whoLower(edit.by))} · ${edit.when}</p>` : ''}</div>
          <button class="btn btn-outline btn-sm" data-go="${entry.id}">Open lesson</button></div>
        <div class="rv-diff-body">${paragraphDiff(parasAt(entry.id, range.t), currentParas(entry.id))}</div>
      </section>`;
    })
    .join('');

  return `<div class="rv-changes-bar">${picker}<span class="rv-range-count">${changed.length} ${changed.length === 1 ? 'lesson' : 'lessons'} changed</span></div>
    ${cards || '<p class="rv-empty-line">Nothing has changed in this time.</p>'}`;
}

function reviewersColumn() {
  const rows = state.reviewers
    .map(
      (reviewer) =>
        `<li>${avatar(reviewer.id)}<span class="rv-person">${esc(member(reviewer.id).name)}${isMe(reviewer.id) ? ' <span class="muted">(you)</span>' : ''}</span><span class="rv-person-status">${REVIEWER_LABEL[reviewer.status]}</span></li>`
    )
    .join('');

  return `<aside class="rv-aside" aria-label="Reviewers"><p class="rv-aside-title">Reviewers</p>
    ${rows ? `<ul class="rv-people">${rows}</ul>` : '<p class="muted rv-none">None yet</p>'}</aside>`;
}

function emptyState() {
  return `<div class="rv-empty">
    <div class="rv-empty-icon">${icon('review', 22)}</div>
    <h2>Ask your team to review this course</h2>
    <p>Reviewers read the course, comment on anything that needs fixing, then approve it or request changes. You publish when it's ready.</p>
    <div class="pop-host rv-empty-action">
      <button class="btn btn-primary btn-sm" data-act="open-request" data-testid="course-review-request">Request review</button>
      ${state.pop === 'request' ? requestPop() : ''}
    </div>
  </div>`;
}

function renderReview() {
  const status = reviewStatus();
  if (status === 'draft' && !state.events.length) {
    $('page').innerHTML = `<div class="rv-page">${emptyState()}</div>`;
    return;
  }

  const meta = STATUS[status];
  const action = primaryAction(status);
  const actionPop = action && action.pop === state.pop ? (action.pop === 'request' ? requestPop() : submitPop()) : '';
  const anyRequestPop = state.pop === 'request-any' ? requestPop() : '';
  const changeCount = changedItems(activeRange()).length;

  $('page').innerHTML = `<div class="rv-page">
    <header class="rv-head">
      <div class="rv-head-text">
        <div class="rv-title-row"><h1>Review</h1><span class="badge ${meta.cls}">${meta.label}</span></div>
        <p class="rv-next">${esc(nextStepText(status))}</p>
      </div>
      <div class="rv-head-actions pop-host">
        ${action ? `<button class="btn btn-primary btn-sm" data-act="${action.act}" data-testid="course-review-primary">${action.label}</button>` : ''}
        <button class="btn btn-outline btn-sm btn-icon-sm tip tip-end" data-tip="More" aria-label="More" data-act="pop" data-pop="more">${icon('more')}</button>
        ${actionPop}${anyRequestPop}${state.pop === 'more' ? morePop(status) : ''}
      </div>
    </header>
    <div class="seg-toggle rv-tabs" role="tablist">
      <button role="tab" class="${state.tab === 'activity' ? 'on' : ''}" aria-selected="${state.tab === 'activity'}" data-act="tab" data-tab="activity">Activity</button>
      <button role="tab" class="${state.tab === 'changes' ? 'on' : ''}" aria-selected="${state.tab === 'changes'}" data-act="tab" data-tab="changes">Changes${changeCount ? `<span class="rv-tab-count">${changeCount}</span>` : ''}</button>
    </div>
    <div class="rv-grid">
      <div class="rv-main">${state.tab === 'activity' ? activityTab() : changesTab()}</div>
      ${reviewersColumn()}
    </div>
  </div>`;
}

function renderPage() {
  if (state.view === 'review') renderReview();
  else renderLesson();
}

function renderViewerSelect() {
  $('viewer').innerHTML = TEAM.map(
    (person) =>
      `<option value="${person.id}" ${isMe(person.id) ? 'selected' : ''}>${esc(person.name)}${person.id === state.requester ? ' (asked for review)' : ''}</option>`
  ).join('');
  $('scenario').value = state.scenario;
}

function renderAll() {
  renderHeader();
  renderSidebar();
  renderPage();
  renderViewerSelect();
}

/* ------------------------------------------------------------------ actions */

function goTo(view) {
  state.view = view;
  state.pop = null;
  state.selection = null;
  renderAll();
  window.scrollTo(0, 0);
}

function openThreadInReview(threadId) {
  state.view = 'review';
  state.tab = 'activity';
  state.expanded = threadId;
  state.selection = null;
  renderAll();
  requestAnimationFrame(() => {
    const card = $('thread-' + threadId);
    if (card) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}

function openThreadInLesson(threadId) {
  goTo(state.threads[threadId].itemId);
  requestAnimationFrame(() => {
    const mark = document.querySelector(`.hl[data-thread="${threadId}"]`);
    if (!mark) return toast('This comment is resolved, so the text is no longer highlighted');

    mark.classList.add('flash');
    mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}

function openRequest(popName) {
  state.pop = state.pop === popName ? null : popName;
  state.picked = state.reviewers
    .filter((reviewer) => reviewer.status === 'changes' && !isMe(reviewer.id))
    .map((reviewer) => reviewer.id);
}

function sendRequest() {
  const fresh = state.picked.filter((id) => !state.reviewers.some((reviewer) => reviewer.id === id));
  const again = state.picked.filter((id) => !fresh.includes(id));
  if (reviewStatus() === 'draft') state.requester = state.viewer;
  fresh.forEach((id) => state.reviewers.push({ id, status: 'pending' }));
  again.forEach((id) => {
    state.reviewers.find((reviewer) => reviewer.id === id).status = 'pending';
  });
  if (fresh.length) addEvent({ type: 'requested', by: state.viewer, who: fresh });
  if (again.length) addEvent({ type: 'rerequested', by: state.viewer, who: again });
  toast(`${nameList(state.picked)} will be notified`);
  state.picked = [];
  state.pop = null;
}

function submitReview() {
  const note = (drafts.reviewNote || '').trim();
  const verdict = state.verdict;
  addEvent({ type: 'review', by: state.viewer, verdict, note });
  const existing = myReviewer();
  if (existing) existing.status = verdict;
  else state.reviewers.push({ id: state.viewer, status: verdict });
  delete drafts.reviewNote;
  state.pop = null;
  state.verdict = 'approved';
  if (state.requester) toast(`${firstName(state.requester)} will be notified`);
}

function postThread(itemId, quote, key) {
  const body = (drafts[key] || '').trim();
  if (!body) return false;

  const threadId = 'n' + threadSeq++;
  state.threads[threadId] = {
    itemId,
    quote,
    status: 'open',
    comments: [{ author: state.viewer, body, when: 'just now' }]
  };
  addEvent({ type: 'thread', by: state.viewer, threadId });
  delete drafts[key];
  return true;
}

function reply(threadId) {
  const key = 'reply:' + threadId;
  const body = (drafts[key] || '').trim();
  if (!body) return;

  const thread = state.threads[threadId];
  thread.comments.push({ author: state.viewer, body, when: 'just now' });
  thread.status = 'open';
  delete drafts[key];
}

function openPublish() {
  state.pop = null;
  const status = reviewStatus();
  const openThreads = Object.values(state.threads).filter((thread) => thread.status === 'open');
  const dialog = $('dialog');
  if (status === 'approved' && !openThreads.length) {
    const approvers = nameList(state.reviewers.map((reviewer) => reviewer.id));
    dialog.innerHTML = `<div class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="dlgTitle">
      <h2 id="dlgTitle">Publish ${COURSE_TITLE}?</h2>
      <p>Approved by ${esc(approvers)}. Learners will be able to enrol.</p>
      <div class="dialog-foot"><span></span><span><button class="btn btn-outline btn-sm" data-act="dialog-cancel">Cancel</button><button class="btn btn-primary btn-sm" data-act="dialog-publish">Publish</button></span></div></div>`;
    dialog.hidden = false;
    return;
  }

  const rows = state.reviewers
    .filter((reviewer) => reviewer.status !== 'approved')
    .map((reviewer) => `<li>${esc(member(reviewer.id).name)}<span>${REVIEWER_LABEL[reviewer.status]}</span></li>`);
  if (status === 'draft') rows.push('<li>Nobody has reviewed this course<span>It is a draft</span></li>');
  if (openThreads.length)
    rows.push(
      `<li>${openThreads.length} unresolved ${openThreads.length === 1 ? 'comment' : 'comments'}<span>See Review</span></li>`
    );
  const title = status === 'approved' ? 'Some comments are unresolved' : "This course isn't approved yet";
  dialog.innerHTML = `<div class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="dlgTitle">
    <h2 id="dlgTitle">${title}</h2>
    <p>You can still publish. Learners never see review comments.</p>
    <ul class="dlg-list">${rows.join('')}</ul>
    <div class="dialog-foot"><span></span><span><button class="btn btn-outline btn-sm" data-act="dialog-cancel">Cancel</button><button class="btn btn-primary btn-sm" data-act="dialog-publish">Publish anyway</button></span></div></div>`;
  dialog.hidden = false;
}

function closeDialog() {
  $('dialog').hidden = true;
  $('dialog').innerHTML = '';
}

const ACTIONS = {
  'toggle-sidebar': () => document.body.classList.toggle('side-collapsed'),
  pop: (data) => {
    state.pop = state.pop === data.pop ? null : data.pop;
  },
  toast: (data) => toast(data.msg),
  tab: (data) => {
    state.tab = data.tab;
  },
  range: (data) => {
    state.range = data.range;
  },
  'view-changes': () => {
    state.tab = 'changes';
  },
  'open-request': () => openRequest('request'),
  'open-request-any': () => openRequest('request-any'),
  pick: (data) => {
    state.picked = state.picked.includes(data.id)
      ? state.picked.filter((id) => id !== data.id)
      : [...state.picked, data.id];
  },
  'send-request': () => sendRequest(),
  'open-submit': () => {
    state.pop = state.pop === 'submit' ? null : 'submit';
  },
  verdict: (data) => {
    state.verdict = data.v;
  },
  'submit-review': () => submitReview(),
  expand: (data) => {
    state.expanded = data.thread;
  },
  reply: (data) => reply(data.thread),
  resolve: (data) => {
    const thread = state.threads[data.thread];
    thread.status = 'resolved';
    thread.resolvedBy = state.viewer;
    state.expanded = null;
  },
  reopen: (data) => {
    state.threads[data.thread].status = 'open';
  },
  'open-in-lesson': (data) => openThreadInLesson(data.thread),
  'post-general': () => postThread(null, null, 'general'),
  'post-selection': () => {
    if (!postThread(state.view, state.selection.quote, 'selection')) return;

    state.selection = null;
    toast('Comment added to Review');
  },
  'cancel-selection': () => {
    state.selection = null;
    delete drafts.selection;
  },
  publish: () => openPublish(),
  'mark-draft': () => {
    state.reviewers = [];
    state.requester = null;
    addEvent({ type: 'draft', by: state.viewer });
    toast('Marked as draft. Review requests were withdrawn.');
  },
  'dialog-cancel': () => closeDialog(),
  'dialog-publish': () => {
    closeDialog();
    state.published = true;
    addEvent({ type: 'published', by: state.viewer });
    toast('Course published');
  }
};

const KEEPS_POP = new Set(['pop', 'pick', 'verdict', 'open-request', 'open-request-any', 'open-submit']);

document.addEventListener('click', (event) => {
  const target = event.target;
  const actEl = target.closest('[data-act]');
  if (actEl && !actEl.disabled) {
    event.preventDefault();
    const act = actEl.dataset.act;
    if (!KEEPS_POP.has(act)) state.pop = null;
    ACTIONS[act](actEl.dataset);
    if (act !== 'open-in-lesson') renderAll();
    return;
  }

  const nav = target.closest('[data-go]');
  if (nav) {
    event.preventDefault();
    return goTo(nav.dataset.go);
  }

  if (target === $('dialog')) return closeDialog();

  const mark = target.closest('.hl');
  if (mark) return openThreadInReview(mark.dataset.thread);

  if (state.pop && !target.closest('.pop')) {
    state.pop = null;
    renderAll();
  }
});

document.addEventListener('input', (event) => {
  const key = event.target.dataset && event.target.dataset.key;
  if (key) drafts[key] = event.target.value;
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!$('dialog').hidden) return closeDialog();

  state.pop = null;
  state.selection = null;
  renderAll();
});

$('page').addEventListener('mouseup', (event) => {
  if (event.target.closest('.sel-pop')) return;

  setTimeout(() => {
    const selection = getSelection();
    const float = $('floatComment');
    float.hidden = true;
    if (!selection.rangeCount || selection.isCollapsed) return;

    const range = selection.getRangeAt(0);
    const doc = $('doc');
    if (!doc || !doc.contains(range.startContainer) || !doc.contains(range.endContainer)) return;

    const quote = selection.toString().trim();
    if (!quote) return;

    const rect = range.getBoundingClientRect();
    float.innerHTML = `${icon('comment', 14)} Comment`;
    float.style.left = Math.max(8, rect.left + rect.width / 2 - 45) + 'px';
    float.style.top = Math.max(8, rect.top - 44) + 'px';
    float.hidden = false;
    float.onmousedown = (mouseEvent) => mouseEvent.preventDefault();
    float.onclick = () => {
      const pageRect = $('page').getBoundingClientRect();
      float.hidden = true;
      selection.removeAllRanges();
      state.selection = {
        quote,
        x: Math.round(Math.min(Math.max(16, rect.left - pageRect.left), pageRect.width - 356)),
        y: Math.round(rect.bottom - pageRect.top + 8)
      };
      renderPage();
      requestAnimationFrame(() => {
        const textarea = document.querySelector('.sel-pop textarea');
        if (textarea) textarea.focus();
      });
    };
  }, 0);
});

$('viewer').addEventListener('change', (event) => {
  state.viewer = event.target.value;
  state.pop = null;
  state.picked = [];
  state.range = null;
  state.expanded = null;
  renderAll();
  toast(`Now viewing as ${member(state.viewer).name}`);
});

$('scenario').addEventListener('change', (event) => {
  state = freshState(event.target.value);
  Object.keys(drafts).forEach((key) => delete drafts[key]);
  closeDialog();
  renderAll();
});

$('theme').addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  $('theme').textContent = dark ? 'Light mode' : 'Dark mode';
  try {
    localStorage.setItem('courseReviewProtoTheme', dark ? 'dark' : 'light');
  } catch (error) {}
});

$('reset').addEventListener('click', () => {
  state = freshState(state.scenario);
  Object.keys(drafts).forEach((key) => delete drafts[key]);
  closeDialog();
  renderAll();
});

$('theme').textContent = document.documentElement.classList.contains('dark') ? 'Light mode' : 'Dark mode';
renderAll();

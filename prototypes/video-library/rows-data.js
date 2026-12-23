(function () {
  const KEY = 'cioVideoRows.v1';

  const grad = (hueA, hueB) => `linear-gradient(135deg, oklch(0.5 0.2 ${hueA}), oklch(0.66 0.17 ${hueB}))`;

  const TAGS = [
    { id: 'release-notes', name: 'Release notes', hue: 262 },
    { id: 'getting-started', name: 'Getting started', hue: 163 },
    { id: 'webinar', name: 'Webinar', hue: 25 },
    { id: 'admin', name: 'Admin', hue: 300 },
    { id: 'integrations', name: 'Integrations', hue: 205 },
    { id: 'tips', name: 'Tips', hue: 70 },
    { id: 'customer-stories', name: 'Customer stories', hue: 350 }
  ];

  const VIDEOS = [
    {
      id: 'v1',
      title: "What's new in Loopwise 4.2",
      dur: '4:12',
      aspect: '16:9',
      grad: grad(264, 259),
      date: '2026-03-14',
      tags: ['release-notes', 'admin'],
      lessons: 0,
      published: true,
      desc: 'Smart segments, saved views and the new bulk editor, in four minutes.'
    },
    {
      id: 'v2',
      title: 'Setting up SSO in four minutes',
      dur: '3:48',
      aspect: '16:9',
      grad: grad(163, 162),
      date: '2026-03-02',
      tags: ['admin', 'getting-started'],
      lessons: 0,
      published: true,
      desc: 'Configure Okta or Google Workspace, map groups, test the first login.'
    },
    {
      id: 'v3',
      title: 'Webinar: scaling to fifty workspaces',
      dur: '41:06',
      aspect: '16:9',
      grad: grad(22, 30),
      date: '2026-02-04',
      tags: ['webinar'],
      lessons: 0,
      published: true,
      desc: 'How three ops teams structure workspaces, permissions and reporting.'
    },
    {
      id: 'v4',
      title: 'Import your first dataset',
      dur: '6:20',
      aspect: '16:9',
      grad: grad(40, 55),
      date: '2026-01-28',
      tags: ['getting-started'],
      lessons: 2,
      published: true,
      desc: 'CSV mapping, dedupe rules, and what to do when a column will not match.'
    },
    {
      id: 'v5',
      title: 'Saved views in three minutes',
      dur: '2:55',
      aspect: '16:9',
      grad: grad(300, 315),
      date: '2026-01-19',
      tags: ['getting-started'],
      lessons: 0,
      published: true,
      desc: 'Build a view once, share it with your team, pin it to your sidebar.'
    },
    {
      id: 'v6',
      title: 'Salesforce sync explained',
      dur: '9:41',
      aspect: '16:9',
      grad: grad(200, 210),
      date: '2026-01-11',
      tags: ['integrations'],
      lessons: 1,
      published: true,
      desc: 'Field mapping, sync direction, and how conflicts get resolved.'
    },
    {
      id: 'v7',
      title: 'Q4 roadmap review',
      dur: '28:30',
      aspect: '16:9',
      grad: grad(250, 270),
      date: '2025-12-09',
      tags: [],
      lessons: 0,
      published: false,
      desc: 'Internal recap of what shipped and what is next.'
    },
    {
      id: 'v8',
      title: 'Release notes: March in 48 seconds',
      dur: '0:48',
      aspect: '9:16',
      grad: grad(262, 285),
      date: '2026-03-30',
      tags: ['release-notes'],
      lessons: 0,
      published: true,
      desc: 'Everything that shipped in March, vertical.'
    },
    {
      id: 'v9',
      title: 'Tip: duplicate a view in 30 seconds',
      dur: '0:32',
      aspect: '9:16',
      grad: grad(70, 50),
      date: '2026-03-21',
      tags: ['tips'],
      lessons: 0,
      published: true,
      desc: 'One click, then rename.'
    },
    {
      id: 'v10',
      title: 'Tip: keyboard shortcuts you will use daily',
      dur: '0:41',
      aspect: '9:16',
      grad: grad(100, 130),
      date: '2026-03-12',
      tags: ['tips'],
      lessons: 0,
      published: true,
      desc: 'Six shortcuts, no mouse.'
    },
    {
      id: 'v11',
      title: 'Customer story: how Northwind onboards 400 reps',
      dur: '5:30',
      aspect: '16:9',
      grad: grad(350, 15),
      date: '2026-02-17',
      tags: ['customer-stories'],
      lessons: 0,
      published: true,
      desc: 'Northwind replaced a three-week ramp with a two-day one.'
    },
    {
      id: 'v12',
      title: 'Onboarding walkthrough (internal)',
      dur: '12:10',
      aspect: '16:9',
      grad: grad(180, 195),
      date: '2025-11-20',
      tags: ['getting-started'],
      lessons: 3,
      published: false,
      desc: 'Used in the new-hire course.'
    },
    {
      id: 'v13',
      title: 'Admin roles and permissions',
      dur: '7:02',
      aspect: '16:9',
      grad: grad(300, 330),
      date: '2025-11-05',
      tags: ['admin'],
      lessons: 0,
      published: true,
      desc: 'Who can edit, publish and export.'
    },
    {
      id: 'v14',
      title: 'Tip: bulk edit without leaving the table',
      dur: '0:38',
      aspect: '9:16',
      grad: grad(60, 85),
      date: '2026-03-25',
      tags: ['tips'],
      lessons: 0,
      published: true,
      desc: 'Select, edit, done.'
    }
  ];

  const LAYOUTS = [
    { id: 'carousel', name: 'Carousel', hint: 'Scrolling row of 16:9 cards' },
    { id: 'grid', name: 'Grid', hint: 'Three across, 16:9' },
    { id: 'wide', name: 'Wide', hint: 'One big 16:9, pick from a strip' },
    { id: 'spotlight', name: 'Spotlight', hint: 'One feature plus a short list' },
    { id: 'list', name: 'List', hint: 'Horizontal rows with description' },
    { id: 'shorts', name: 'Shorts', hint: 'Vertical 9:16 carousel' }
  ];

  const DEFAULT_ROWS = [
    {
      id: 'r1',
      title: 'Latest',
      desc: 'The newest walkthroughs, straight from the team.',
      layout: 'wide',
      source: 'pick',
      ids: ['v1', 'v2', 'v5'],
      tags: [],
      limit: 6,
      seeAll: false
    },
    {
      id: 'r2',
      title: 'Getting started',
      desc: '',
      layout: 'carousel',
      source: 'tag',
      ids: [],
      tags: ['getting-started'],
      limit: 8,
      seeAll: true
    },
    {
      id: 'r3',
      title: 'Quick tips',
      desc: 'Under a minute each.',
      layout: 'shorts',
      source: 'tag',
      ids: [],
      tags: ['tips'],
      limit: 8,
      seeAll: false
    },
    {
      id: 'r4',
      title: 'Webinars and stories',
      desc: '',
      layout: 'list',
      source: 'pick',
      ids: ['v3', 'v11'],
      tags: [],
      limit: 6,
      seeAll: true
    }
  ];

  const clone = (value) => JSON.parse(JSON.stringify(value));

  const VR = {
    TAGS,
    LAYOUTS,
    state: null,

    load() {
      let saved = null;
      try {
        saved = JSON.parse(localStorage.getItem(KEY));
      } catch (error) {
        saved = null;
      }
      this.state = saved || { rows: clone(DEFAULT_ROWS), tagMap: {}, published: {}, customTags: [] };
      return this.state;
    },

    save() {
      localStorage.setItem(KEY, JSON.stringify(this.state));
    },

    reset() {
      localStorage.removeItem(KEY);
      this.load();
    },

    allTags() {
      return [...TAGS, ...this.state.customTags];
    },

    tag(id) {
      return this.allTags().find((tag) => tag.id === id);
    },

    tagStyle(id) {
      const tag = this.tag(id);
      const hue = tag ? tag.hue : 260;
      return `color: oklch(0.5 0.2 ${hue}); background: oklch(0.6 0.2 ${hue} / .13); border-color: oklch(0.6 0.2 ${hue} / .32)`;
    },

    videos(extraPublished) {
      const extra = extraPublished || {};
      return VIDEOS.map((video) => ({
        ...video,
        tags: this.state.tagMap[video.id] || video.tags,
        published: Boolean(extra[video.id] ?? this.state.published[video.id] ?? video.published)
      }));
    },

    resolve(row, vids) {
      const byId = new Map(vids.map((video) => [video.id, video]));
      if (row.source === 'pick') {
        return row.ids.map((id) => byId.get(id)).filter(Boolean);
      }
      const wanted = new Set(row.tags);
      return vids
        .filter((video) => video.published)
        .filter((video) => wanted.size === 0 || video.tags.some((tagId) => wanted.has(tagId)))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, row.limit);
    },

    usage(video, rows, vids) {
      const onRows = rows.filter((row) => this.resolve(row, vids).some((item) => item.id === video.id));
      return { rows: onRows, lessons: video.lessons };
    },

    isUnused(video, rows, vids) {
      const usage = this.usage(video, rows, vids);
      return usage.rows.length === 0 && usage.lessons === 0;
    },

    newRow() {
      return {
        id: 'r' + Math.random().toString(36).slice(2, 7),
        title: 'New row',
        desc: '',
        layout: 'carousel',
        source: 'pick',
        ids: [],
        tags: [],
        limit: 6,
        seeAll: false
      };
    },

    clone
  };

  VR.load();
  window.VR = VR;
})();

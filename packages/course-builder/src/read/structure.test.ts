import { describe, expect, it } from 'vitest';
import {
  breadcrumbEdges,
  indexPageChildren,
  isListingContent,
  mergeStructure,
  navigationTree,
  pageDataTree,
  type StructureResult
} from './structure';

const HELP = 'https://help.acme.example';
const inHelp = (url: string) => url.startsWith(HELP);

function parentOf(results: StructureResult[], id: string) {
  return mergeStructure(results).edges.get(id);
}

describe('structure: choosing a parent', () => {
  it('never lets page data that only places a page at the top override a breadcrumb naming its parent', () => {
    const article = `${HELP}/articles/42-add-assets`;
    const blob = {
      props: {
        article: [{ title: 'Add assets', url: article }],
        trail: [
          { title: 'Getting started', url: `${HELP}/collections/1-getting-started` },
          { title: 'Setup guides', url: `${HELP}/collections/2-setup-guides` }
        ]
      }
    };
    const known = (url: string) => inHelp(url);
    const html = `<nav aria-label="Breadcrumb"><ol>
      <li><a href="${HELP}/">All collections</a></li>
      <li><a href="${HELP}/collections/1-getting-started">Getting started</a></li>
      <li><a href="${HELP}/collections/2-setup-guides">Setup guides</a></li></ol></nav>`;

    const results = [pageDataTree([blob], article, known), breadcrumbEdges(html, article)];

    expect(mergeStructure([pageDataTree([blob], article, known)]).edges.get(article)?.parentId).toBeNull();
    expect(parentOf(results, article)?.parentId).toBe(`${HELP}/collections/2-setup-guides`);
    expect(parentOf(results, `${HELP}/collections/2-setup-guides`)?.parentId).toBe(
      `${HELP}/collections/1-getting-started`
    );
  });

  it('takes the parent from the breadcrumb and the position from that parent’s own list, not from a preview elsewhere', () => {
    const article = `${HELP}/articles/7-invite-users`;
    const homePreview = indexPageChildren(
      `<h2>Users</h2><ul><li><a href="/articles/9-roles">Roles</a></li><li><a href="/articles/7-invite-users">Invite users</a></li><li><a href="/articles/8-remove">Remove users</a></li></ul>`,
      `${HELP}/`,
      inHelp
    );
    const sectionList = indexPageChildren(
      `<ul><li><a href="/articles/5-overview">Overview</a></li><li><a href="/articles/9-roles">Roles</a></li><li><a href="/articles/7-invite-users">Invite users</a></li></ul>`,
      `${HELP}/sections/3-users`,
      inHelp
    );
    const crumbs = breadcrumbEdges(
      `<ol class="breadcrumbs"><li><a href="/">Help</a></li><li><a href="/sections/3-users">Users</a></li></ol>`,
      article
    );

    const edge = parentOf([{ edges: homePreview, groups: [] }, { edges: sectionList, groups: [] }, crumbs], article);

    expect(edge).toMatchObject({ parentId: `${HELP}/sections/3-users`, position: 2 });
  });
});

describe('structure: breadcrumbs', () => {
  it('drops a last crumb without a link, which names the page itself', () => {
    const article = `${HELP}/articles/42-add-assets`;
    const result = breadcrumbEdges(
      `<nav aria-label="breadcrumb"><ol>
        <li><a href="/">All collections</a></li>
        <li><a href="/collections/2-setup-guides">Setup guides</a></li>
        <li>Add assets</li></ol></nav>`,
      article
    );

    expect(result.groups).toEqual([]);
    expect(result.edges[result.edges.length - 1]).toMatchObject({
      childId: article,
      parentId: `${HELP}/collections/2-setup-guides`
    });
  });

  it('reads a trail once when it repeats itself in a nested menu, and skips the current page item', () => {
    const article = `${HELP}/solutions/articles/12-submit-a-ticket`;
    const html = `<nav><ol class="breadcrumb">
      <li><a href="/support/home">Home</a></li>
      <li><a href="/solutions/1-getting-started">Getting started</a></li>
      <li><a href="/solutions/folders/4-drive">Drive</a></li>
      <li class="more"><a href="#">…</a><ul>
        <li><a href="/solutions/1-getting-started">Getting started</a></li>
        <li><a href="/solutions/folders/4-drive">Drive</a></li></ul></li>
      <li aria-current="page">Submit a ticket</li></ol></nav>`;

    expect(breadcrumbEdges(html, article).edges.map((edge) => [edge.childId, edge.parentId])).toEqual([
      [`${HELP}/support/home`, null],
      [`${HELP}/solutions/1-getting-started`, `${HELP}/support/home`],
      [`${HELP}/solutions/folders/4-drive`, `${HELP}/solutions/1-getting-started`],
      [article, `${HELP}/solutions/folders/4-drive`]
    ]);
    expect(navigationTree(html, article, inHelp).edges).toEqual([]);
  });
});

describe('structure: listing pages', () => {
  it('calls content made of the titles of the pages it lists a listing, in HTML and in Markdown', () => {
    const collection = `${HELP}/collections/2-setup-guides`;
    const titles = ['Add assets', 'Add parts', 'Create a maintenance template', 'Invite your team'];
    const html = `<h1>Setup guides</h1><p>4 articles</p><ul>${titles
      .map((title, index) => `<li><a href="/articles/${index}">${title}</a></li>`)
      .join('')}</ul>`;
    const markdown = `# Setup guides\n\n${titles.map((title, index) => `- [${title}](${HELP}/articles/${index})`).join('\n')}`;

    expect(isListingContent({ format: 'html', text: html }, collection, inHelp)).toBe(true);
    expect(isListingContent({ format: 'markdown', text: markdown }, collection, inHelp)).toBe(true);
  });

  it('keeps an article that links to other pages as an article', () => {
    const article = `${HELP}/articles/7-invite-users`;
    const text = `<h1>Invite users</h1><p>Open the team page, choose who to invite and pick the role each person gets. Invitations expire after a week, and you can send one again at any time from the same page. People who already belong to another team keep their own settings.</p><h2>Related</h2><ul><li><a href="/articles/9-roles">Roles</a></li><li><a href="/articles/8-remove">Remove users</a></li></ul>`;

    expect(isListingContent({ format: 'html', text }, article, inHelp)).toBe(false);
  });
});

const inScope = (url: string) => url.startsWith('https://acme.com/docs');

describe('structure signals', () => {
  it('numbers the items of a menu across its lists, so lists under one parent do not interleave', () => {
    const html =
      '<nav><ul><li><a href="/docs/a">A</a></li><li><a href="/docs/b">B</a></li></ul>' +
      '<ul><li><a href="/docs/c">C</a></li><li><a href="/docs/d">D</a></li></ul></nav>';

    const { edges } = navigationTree(html, 'https://acme.com/docs/a', inScope);

    expect(edges.map((edge) => [new URL(edge.childId).pathname, edge.position])).toEqual([
      ['/docs/a', 0],
      ['/docs/b', 1],
      ['/docs/c', 2],
      ['/docs/d', 3]
    ]);
  });

  it('makes a menu label whose link is only "#" a group, not the current page', () => {
    const html =
      '<nav><ul><li><a href="#">Reports</a><ul><li><a href="/docs/r1">R1</a></li><li><a href="/docs/r2">R2</a></li>' +
      '<li><a href="/docs/r3">R3</a></li></ul></li></ul></nav>';

    const { edges, groups } = navigationTree(html, 'https://acme.com/docs/r1', inScope);

    expect(groups.map((group) => group.title)).toEqual(['Reports']);
    expect(edges.filter((edge) => edge.parentId === groups[0].id)).toHaveLength(3);
  });

  it('keeps a group whose title holds a slash apart from the group at that path', () => {
    const html =
      '<nav><ul>' +
      '<li><a href="/docs/a">A</a><ul><li><span>Setup/Reports</span><ul><li><a href="/docs/a/r1">R1</a></li><li><a href="/docs/a/r2">R2</a></li></ul></li></ul></li>' +
      '<li><a href="/docs/a/Setup">Setup</a><ul><li><span>Reports</span><ul><li><a href="/docs/a/Setup/r3">R3</a></li></ul></li></ul></li>' +
      '</ul></nav>';

    const { groups } = navigationTree(html, 'https://acme.com/docs/a', inScope);

    expect(groups.map((group) => group.title)).toEqual(['Setup/Reports', 'Reports']);
    expect(new Set(groups.map((group) => group.id)).size).toBe(2);
  });

  it('keeps the next page of an empty listing as its child, and drops links to its ancestors', () => {
    const html = '<a href="/docs">Docs</a><a href="/docs/list?page=2">Next</a>';

    const edges = indexPageChildren(html, 'https://acme.com/docs/list', inScope, true);

    expect(edges.map((edge) => edge.childId)).toEqual(['https://acme.com/docs/list?page=2']);
  });

  it('leaves links to other hosts out of the index share', () => {
    const words = Array.from({ length: 200 }, (_, index) => `word${index}`).join(' ');
    const links = [1, 2, 3].map((number) => `<li><a href="/docs/g${number}">Guide ${number}</a></li>`).join('');
    const external = `<p><a href="https://elsewhere.example/">${words}</a></p>`;
    const html = `<p>Read the guides first.</p><ul>${links}</ul>${external}`;

    expect(indexPageChildren(html, 'https://acme.com/docs/list', inScope)).toEqual([]);
    expect(
      indexPageChildren(
        `<ul>${[1, 2, 3].map((number) => `<li><a href="/docs/g${number}">${words}</a></li>`).join('')}</ul>`,
        'https://acme.com/docs/list',
        inScope
      )
    ).toHaveLength(3);
  });

  it('counts the words of adjoining block elements apart, so minified prose is not read as a listing', () => {
    const own = Array.from({ length: 40 }, (_, index) => `<p>word${index}</p>`).join('');
    const links = Array.from(
      { length: 13 },
      (_, index) => `<li><a href="/docs/t${index}">Guide to topic number ${index}</a></li>`
    ).join('');

    const listing = isListingContent(
      { format: 'html', text: `${own}<ul>${links}</ul>` },
      'https://acme.com/docs/x',
      inScope
    );

    expect(listing).toBe(false);
  });

  it('counts linked words against all words with the same word boundaries', () => {
    const own = Array.from({ length: 40 }, (_, index) => `word${index}`).join(' ');
    const links = Array.from({ length: 40 }, (_, index) => `<a href="/docs/t${index}">t${index}</a>`).join(',');
    const markdownLinks = Array.from({ length: 40 }, (_, index) => `[t${index}](https://acme.com/docs/t${index})`).join(
      ','
    );

    expect(
      isListingContent({ format: 'html', text: `<p>${own}</p><p>${links}</p>` }, 'https://acme.com/docs/x', inScope)
    ).toBe(false);
    expect(
      isListingContent({ format: 'markdown', text: `${own}\n\n${markdownLinks}` }, 'https://acme.com/docs/x', inScope)
    ).toBe(false);
  });

  it('walks a nested menu list that sits inside wrapper elements of its item', () => {
    const html =
      '<nav><ul><li><a href="/docs/a">A</a><section><div><ul><li><a href="/docs/a1">A1</a></li>' +
      '<li><a href="/docs/a2">A2</a></li></ul></div></section></li><li><a href="/docs/b">B</a></li></ul></nav>';

    const { edges } = navigationTree(html, 'https://acme.com/docs/a', inScope);

    expect(
      edges.map((edge) => [new URL(edge.childId).pathname, edge.parentId && new URL(edge.parentId).pathname])
    ).toEqual([
      ['/docs/a', null],
      ['/docs/a1', '/docs/a'],
      ['/docs/a2', '/docs/a'],
      ['/docs/b', null]
    ]);
  });

  it('places a page-data item by the first of its URL fields that names a known page', () => {
    const known = new Set(['https://acme.com/docs/setup', 'https://acme.com/docs/reports']);
    const sidebar = [
      { title: 'Setup', slug: 'overview', permalink: '/docs/setup' },
      { title: 'Reports', slug: 'summary', permalink: '/docs/reports' }
    ];

    const { edges } = pageDataTree([{ sidebar }], 'https://acme.com/docs/setup', (url) => known.has(url));

    expect(edges.map((edge) => [edge.childId, edge.position])).toEqual([
      ['https://acme.com/docs/setup', 0],
      ['https://acme.com/docs/reports', 1]
    ]);
  });

  it('places the children of a known page object under that page, not at the root', () => {
    const known = new Set([
      'https://acme.com/docs/setup',
      'https://acme.com/docs/install',
      'https://acme.com/docs/restore'
    ]);
    const data = {
      blocks: [
        {
          title: 'Setup',
          url: '/docs/setup',
          children: [
            { title: 'Install', url: '/docs/install' },
            { title: 'Restore', url: '/docs/restore' }
          ]
        }
      ]
    };

    const { edges } = pageDataTree([data], 'https://acme.com/docs', (url) => known.has(url));
    const short = (url: string | null) => (url ? url.replace('https://acme.com/docs/', '') : null);

    expect(edges.map((edge) => [short(edge.childId), short(edge.parentId)])).toEqual([
      ['setup', null],
      ['install', 'setup'],
      ['restore', 'setup']
    ]);
  });

  it('breaks a cycle of chosen parents, leaving the later node at the top', () => {
    const merged = mergeStructure([
      {
        edges: [
          {
            childId: 'https://acme.com/docs/a',
            parentId: 'https://acme.com/docs/b',
            position: 0,
            signal: 'navigation'
          },
          { childId: 'https://acme.com/docs/b', parentId: 'https://acme.com/docs/a', position: 0, signal: 'breadcrumb' }
        ],
        groups: []
      }
    ]);

    expect(merged.edges.get('https://acme.com/docs/a')?.parentId).toBe('https://acme.com/docs/b');
    expect(merged.edges.get('https://acme.com/docs/b')?.parentId).toBeNull();
  });
});

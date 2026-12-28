// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  findKbHeadingTarget,
  readKbHeadingTargets,
  replaceLocationFragment,
  revealLocationKbHeading,
  waitForKbHeadingTarget
} from './kb-heading-anchor-dom';
import { parseKbPageUrl, resolveKbSectionLink, toKbSectionLinkTarget } from './kb-section-link-utils';
import { findKbCitationLink, toAbsoluteKbPageLinks } from './kb-lesson-reading-utils';

const PAGE_ID = '8f000000-2000-4000-8000-000000000001';

function renderBlocks(html: string) {
  const root = document.createElement('div');
  root.innerHTML = `<div data-block-id="b1">${html}</div>`;
  document.body.append(root);

  return root;
}

afterEach(() => {
  document.body.innerHTML = '';
  history.replaceState(null, '', '/');
});

describe('kb heading anchors in the page', () => {
  it('reads editor headings, whose id is the stable id, with readable anchors', () => {
    const root = renderBlocks(
      '<h2 id="h-1" data-toc-id="h-1">Install</h2><p>x</p><h3 id="h-2" data-toc-id="h-2">Install</h3><h2></h2>'
    );

    expect(readKbHeadingTargets(root).map(({ id, anchor }) => ({ id, anchor }))).toEqual([
      { id: 'h-1', anchor: 'install' },
      { id: 'h-2', anchor: 'install-2' }
    ]);
  });

  it('finds a heading by readable anchor or stable id, and follows a rename by id', () => {
    const root = renderBlocks('<h2 data-toc-id="h-1">Install the app</h2>');

    expect(findKbHeadingTarget(root, 'install-the-app')?.id).toBe('h-1');
    expect(findKbHeadingTarget(root, 'h-1')?.anchor).toBe('install-the-app');
    expect(findKbHeadingTarget(root, 'install')).toBeNull();
  });

  it('waits for a heading that renders later and gives up on one that never does', async () => {
    vi.useFakeTimers();
    const root = renderBlocks('');
    const later = waitForKbHeadingTarget(root, 'setup', 1000);
    const never = waitForKbHeadingTarget(root, 'gone', 1000);

    root.querySelector('[data-block-id]')!.innerHTML = '<h2 data-toc-id="h-9">Setup</h2>';
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1000);

    expect((await later.promise)?.id).toBe('h-9');
    expect(await never.promise).toBeNull();
    vi.useRealTimers();
  });

  it('rewrites a stable-id fragment to the readable anchor and drops a fragment whose heading is gone', async () => {
    const root = renderBlocks('<h2 data-toc-id="h-1">Billing</h2>');
    root.querySelector('h2')!.scrollIntoView = vi.fn();

    history.replaceState(null, '', '/kb/page#h-1');
    revealLocationKbHeading(root);
    await Promise.resolve();
    await Promise.resolve();
    expect(window.location.hash).toBe('#billing');
    expect(root.querySelector('h2')!.scrollIntoView).toHaveBeenCalled();

    vi.useFakeTimers();
    history.replaceState(null, '', '/kb/page#deleted');
    revealLocationKbHeading(root, { timeoutMs: 100 });
    await vi.advanceTimersByTimeAsync(100);
    expect(window.location.hash).toBe('');
    vi.useRealTimers();
  });

  it('replaces the fragment without adding history entries', () => {
    const length = history.length;
    replaceLocationFragment('install');

    expect(window.location.hash).toBe('#install');
    expect(history.length).toBe(length);
  });
});

describe('links to a section', () => {
  const page = { id: PAGE_ID, title: 'Setup guide', href: `/org/acme/kb/${PAGE_ID}` };
  const headings = [
    { id: 'h-1', anchor: 'install-the-cli', title: 'Install the CLI', level: 2 },
    { id: null, anchor: 'sign-in', title: 'Sign in', level: 2 }
  ];

  it('links to the heading with its anchor and stable id', () => {
    expect(toKbSectionLinkTarget(page, headings[0])).toEqual({
      id: PAGE_ID,
      title: 'Install the CLI',
      href: `/org/acme/kb/${PAGE_ID}#install-the-cli`,
      headingId: 'h-1'
    });
  });

  it('resolves a pasted fragment by anchor or id, and links the page when the heading is gone', () => {
    expect(resolveKbSectionLink(page, headings, 'sign-in').href).toBe(`/org/acme/kb/${PAGE_ID}#sign-in`);
    expect(resolveKbSectionLink(page, headings, 'h-1').headingId).toBe('h-1');
    expect(resolveKbSectionLink(page, headings, 'gone')).toBe(page);
  });

  it('recognizes dashboard and help center URLs of the organization only', () => {
    const pages = [{ id: PAGE_ID, slug: 'setup-guide', title: 'Setup guide' }];
    const origins = ['https://app.example.com', 'https://acme.example.com'];

    expect(parseKbPageUrl(`https://app.example.com/org/acme/kb/${PAGE_ID}#sign-in`, { origins, pages })).toEqual({
      page: pages[0],
      fragment: 'sign-in'
    });
    expect(
      parseKbPageUrl('https://acme.example.com/help/setup-guide#h-1', { origins, pages, sitePath: 'help' })?.fragment
    ).toBe('h-1');
    expect(parseKbPageUrl('https://acme.example.com/help/setup-guide', { origins, pages })).toBeNull();
    expect(
      parseKbPageUrl('https://acme.example.com/course/setup-guide', { origins, pages, sitePath: 'help' })
    ).toBeNull();
    expect(parseKbPageUrl('https://acme.example.com/kb/setup-guide', { origins, pages })?.fragment).toBeNull();
    expect(parseKbPageUrl('https://other.example.com/kb/setup-guide', { origins, pages })).toBeNull();
    expect(parseKbPageUrl('https://app.example.com/org/acme/courses/setup-guide', { origins, pages })).toBeNull();
  });
});

describe('cited page links in a lesson', () => {
  const citations = [{ id: 'c-1', kbPageId: PAGE_ID, kbPageSlug: 'setup-guide', kbPageTitle: 'Setup guide' }];

  it('keeps the section of a help center link when pointing it at the public site', () => {
    const html = '<a href="/kb/setup-guide#install-the-cli" class="kb-page-link">Install</a>';

    expect(toAbsoluteKbPageLinks(html, (slug) => `https://acme.example.com/help/${slug}`)).toBe(
      '<a target="_blank" rel="noopener" href="https://acme.example.com/help/setup-guide#install-the-cli" class="kb-page-link">Install</a>'
    );
  });

  it('finds the cited page and section a link points at', () => {
    const origins = ['https://acme.example.com'];

    expect(findKbCitationLink('https://acme.example.com/kb/setup-guide#sign-in', citations, origins)).toEqual({
      citationId: 'c-1',
      kbPageId: PAGE_ID,
      section: 'sign-in'
    });
    expect(findKbCitationLink('https://acme.example.com/help/other-page', citations, origins)).toBeNull();
  });
});

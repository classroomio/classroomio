import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { rebaseMarkdownExports, rebaseMarkdownLinks } from './rebase-markdown-links.mjs';

const help = { origin: 'https://classroomio.com', basePath: '/help' };

test('rebases a root-relative link under the base and keeps its anchor and query', () => {
  const markdown = 'See [cohort analytics](/analytics-and-reporting/track-a-cohort-with-analytics#status?tab=1).';

  assert.equal(
    rebaseMarkdownLinks(markdown, help),
    'See [cohort analytics](https://classroomio.com/help/analytics-and-reporting/track-a-cohort-with-analytics#status?tab=1).'
  );
});

test('keeps a link title', () => {
  assert.equal(
    rebaseMarkdownLinks('[Glossary](/reference/glossary "Terms")', help),
    '[Glossary](https://classroomio.com/help/reference/glossary "Terms")'
  );
});

test('adds only the origin to links already under the base', () => {
  assert.equal(
    rebaseMarkdownLinks('![Card](/help/live-class-lms-card.webp) and [Home](/help)', help),
    '![Card](https://classroomio.com/help/live-class-lms-card.webp) and [Home](https://classroomio.com/help)'
  );
});

test('leaves absolute, protocol-relative, fragment and relative links alone', () => {
  const markdown = [
    '[Docs](https://classroomio.com/docs/api)',
    '[CDN](//cdn.example.com/x)',
    '[Section](#before-you-start)',
    '[Mail](mailto:help@example.com)',
    '![Shot](./images/a.webp)'
  ].join('\n');

  assert.equal(rebaseMarkdownLinks(markdown, help), markdown);
});

test('rebases reference definitions and href attributes', () => {
  const markdown =
    '[paths]: /learning-paths/understand-learning-paths\n<Card href="/get-started/signup" title="Start">';

  assert.equal(
    rebaseMarkdownLinks(markdown, help),
    '[paths]: https://classroomio.com/help/learning-paths/understand-learning-paths\n<Card href="https://classroomio.com/help/get-started/signup" title="Start">'
  );
});

test('leaves fenced code blocks untouched', () => {
  const markdown = ['```md', '[Example](/not-a-real-page)', '```', '[Real](/reference/glossary)'].join('\n');

  assert.equal(
    rebaseMarkdownLinks(markdown, help),
    ['```md', '[Example](/not-a-real-page)', '```', '[Real](https://classroomio.com/help/reference/glossary)'].join(
      '\n'
    )
  );
});

test('keeps links into a sibling site on that site', () => {
  const docs = { origin: 'https://classroomio.com', basePath: '/docs', siblingBasePaths: ['/help'] };

  assert.equal(
    rebaseMarkdownLinks('[Guide](/help/reference/glossary) and [API](/api/reference#learning-paths)', docs),
    '[Guide](https://classroomio.com/help/reference/glossary) and [API](https://classroomio.com/docs/api/reference#learning-paths)'
  );
});

test('keeps query strings on site-root links for the current and sibling site', () => {
  const docs = { origin: 'https://classroomio.com', basePath: '/docs', siblingBasePaths: ['/help'] };

  assert.equal(
    rebaseMarkdownLinks('[Search help](/help?search=path) and [Search docs](/docs?search=path)', docs),
    '[Search help](https://classroomio.com/help?search=path) and [Search docs](https://classroomio.com/docs?search=path)'
  );
  assert.equal(
    rebaseMarkdownLinks('[Search help](/help?search=path) and [Search docs](/docs?search=path)', {
      ...help,
      siblingBasePaths: ['/docs']
    }),
    '[Search help](https://classroomio.com/help?search=path) and [Search docs](https://classroomio.com/docs?search=path)'
  );
});

test('does not close a fence on a fence line with an info string', () => {
  const markdown = ['~~~md', '~~~example', '[Example](/example)', '~~~', '[Real](/reference/glossary)'].join('\n');

  assert.equal(
    rebaseMarkdownLinks(markdown, help),
    [
      '~~~md',
      '~~~example',
      '[Example](/example)',
      '~~~',
      '[Real](https://classroomio.com/help/reference/glossary)'
    ].join('\n')
  );
});

test('is idempotent', () => {
  const once = rebaseMarkdownLinks('[A](/a) [B](/help/b)', help);

  assert.equal(rebaseMarkdownLinks(once, help), once);
});

test('rewrites page mirrors, the full-text bundle and JSON page payloads', async () => {
  const siteRoot = await mkdtemp(join(tmpdir(), 'rebase-markdown-'));

  try {
    await mkdir(join(siteRoot, 'analytics-and-reporting'), { recursive: true });
    await mkdir(join(siteRoot, 'api', 'docs', 'pages', 'analytics-and-reporting'), { recursive: true });
    await writeFile(join(siteRoot, 'analytics-and-reporting', 'path.md'), '[Cohort](/analytics-and-reporting/cohort)');
    await writeFile(join(siteRoot, 'analytics-and-reporting', 'path.mdx'), '<Card href="/reference/glossary" />');
    await writeFile(join(siteRoot, 'llms-full.txt'), '[Cohort](/analytics-and-reporting/cohort)');
    await writeFile(join(siteRoot, 'index.html'), '<a href="/help/x">x</a> [Raw](/x)');
    await writeFile(
      join(siteRoot, 'api', 'docs', 'pages', 'analytics-and-reporting', 'path.json'),
      JSON.stringify({ route: '/analytics-and-reporting/path', markdown: '[Cohort](/analytics-and-reporting/cohort)' })
    );

    const changed = await rebaseMarkdownExports(siteRoot, help);
    const cohortUrl = 'https://classroomio.com/help/analytics-and-reporting/cohort';
    const payload = JSON.parse(
      await readFile(join(siteRoot, 'api', 'docs', 'pages', 'analytics-and-reporting', 'path.json'), 'utf8')
    );

    assert.equal(changed, 4);
    assert.equal(
      await readFile(join(siteRoot, 'analytics-and-reporting', 'path.md'), 'utf8'),
      `[Cohort](${cohortUrl})`
    );
    assert.equal(
      await readFile(join(siteRoot, 'analytics-and-reporting', 'path.mdx'), 'utf8'),
      '<Card href="https://classroomio.com/help/reference/glossary" />'
    );
    assert.equal(await readFile(join(siteRoot, 'llms-full.txt'), 'utf8'), `[Cohort](${cohortUrl})`);
    assert.equal(payload.markdown, `[Cohort](${cohortUrl})`);
    assert.equal(payload.route, '/analytics-and-reporting/path');
    assert.equal(await readFile(join(siteRoot, 'index.html'), 'utf8'), '<a href="/help/x">x</a> [Raw](/x)');
  } finally {
    await rm(siteRoot, { recursive: true, force: true });
  }
});

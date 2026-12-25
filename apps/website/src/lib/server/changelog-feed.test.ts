import assert from 'node:assert/strict';
import { parseChangelogFeed } from './changelog-feed.ts';

const feed = `<?xml version="1.0"?><rss><channel>
<item>
  <title>Older &amp; simpler</title>
  <link>https://feedback.classroomio.com/updates/older-update</link>
  <pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate>
  <description>Short text only…</description>
  <category>improvement</category>
  <content:encoded>&lt;h2&gt;Heading&lt;/h2&gt;</content:encoded>
</item>
<item>
  <title>Meet the New ClassroomIO</title>
  <link>https://feedback.classroomio.com/updates/classroomio-v1-launch</link>
  <pubDate>Sat, 05 Dec 2026 07:34:22 GMT</pubDate>
  <description>Cut off…</description>
  <category>new feature</category>
  <category>ai</category>
  <content:encoded>&lt;p&gt;&lt;img src=&quot;https://cdn.example.com/cover.png?a=1&amp;amp;b=2&quot; alt=&quot;&quot;&gt;&lt;/p&gt;
&lt;p&gt;The wait is &lt;strong&gt;over&lt;/strong&gt;. It&amp;apos;s live.&lt;/p&gt;
&lt;p&gt;&lt;a href=&quot;https://www.youtube.com/embed/1mMlLDZDZcA?rel=1&quot;&gt;YouTube video&lt;/a&gt;&lt;/p&gt;</content:encoded>
</item>
<item><title>No link</title><pubDate>Sat, 05 Dec 2026 07:34:22 GMT</pubDate></item>
<item><title>Bad date</title><link>https://feedback.classroomio.com/updates/bad</link><pubDate>nope</pubDate></item>
</channel></rss>`;

const entries = parseChangelogFeed(feed);

assert.equal(entries.length, 2);
assert.deepEqual(entries[0], {
  id: 'classroomio-v1-launch',
  title: 'Meet the New ClassroomIO',
  summary: "The wait is over. It's live.",
  videoId: '1mMlLDZDZcA',
  url: 'https://feedback.classroomio.com/updates/classroomio-v1-launch',
  coverUrl: 'https://cdn.example.com/cover.png?a=1&b=2',
  publishedAt: '2026-12-05T07:34:22.000Z',
  tags: ['new feature', 'ai']
});
assert.deepEqual(entries[1], {
  id: 'older-update',
  title: 'Older & simpler',
  summary: 'Short text only…',
  videoId: null,
  url: 'https://feedback.classroomio.com/updates/older-update',
  coverUrl: null,
  publishedAt: '2026-12-01T10:00:00.000Z',
  tags: ['improvement']
});
assert.deepEqual(parseChangelogFeed('not xml'), []);

console.log('changelog-feed tests passed');

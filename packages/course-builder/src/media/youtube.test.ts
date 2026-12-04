import { describe, expect, it } from 'vitest';
import { FetchError, type FetchResponse, type FetchOptions, type Fetcher } from '../fetch/types';
import { channelIdOf, channelVideos, chapterTitles, matchVideo, type ChannelVideo } from './youtube';
import type { CorpusBlock } from '../corpus/types';
import type { BriefLesson } from '../plan/briefs';
import { oembedInfo, withLessonMedia } from './lesson-media';

function fetcherFor(routes: Record<string, string>) {
  const requested: string[] = [];

  return {
    requested,
    async get(url: string): Promise<FetchResponse> {
      requested.push(url);
      const body = routes[url];

      return {
        url,
        status: body === undefined ? 404 : 200,
        body: body ?? '',
        headers: {},
        redirects: [],
        truncated: false
      };
    }
  };
}

const CHANNEL = 'UCacme123';
const FEED = `<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
  <entry><yt:videoId>v1</yt:videoId><title>Add a meter in Acme</title><published>2026-01-01</published>
    <media:group><media:description>0:00 Intro
1:10 Add a meter</media:description></media:group></entry>
  <entry><yt:videoId>v2</yt:videoId><title>Private draft</title></entry>
</feed>`;

function video(id: string, title: string, description = ''): ChannelVideo {
  return { id, url: `https://www.youtube.com/watch?v=${id}`, title, description, publishedAt: null, fetchedAt: 'now' };
}

describe('channel videos', () => {
  it('finds the channel id of a handle from the channel page', async () => {
    const fetcher = fetcherFor({
      'https://www.youtube.com/@acme': `<link rel="canonical" href="https://www.youtube.com/channel/${CHANNEL}">`
    });

    expect(await channelIdOf(fetcher, 'https://www.youtube.com/@acme')).toBe(CHANNEL);
    expect(await channelIdOf(fetcher, `https://www.youtube.com/channel/${CHANNEL}`)).toBe(CHANNEL);
  });

  it('takes a channel id only from a YouTube channel address or a well-formed page value', async () => {
    const fetcher = fetcherFor({
      'https://www.youtube.com/@meta': '<meta itemprop="channelId" content="UCx&part=snippet">',
      'https://www.youtube.com/@clean': `<meta itemprop="channelId" content="${CHANNEL}">`,
      'https://evil.example/youtube.com/channel/UCfake': ''
    });

    expect(await channelIdOf(fetcher, 'https://www.youtube.com/@meta')).toBeNull();
    expect(await channelIdOf(fetcher, 'https://www.youtube.com/@clean')).toBe(CHANNEL);
    expect(await channelIdOf(fetcher, 'https://evil.example/youtube.com/channel/UCfake')).toBeNull();
  });

  it('passes the signal to every request and rejects once it aborts instead of returning no videos', async () => {
    const controller = new AbortController();
    const signals: Array<AbortSignal | undefined> = [];
    const fetcher: Fetcher = {
      async get(url: string, options?: FetchOptions): Promise<FetchResponse> {
        signals.push(options?.signal);
        controller.abort(new Error('cancelled'));
        throw options?.signal?.reason ?? new Error('no signal');
      }
    };

    await expect(
      channelVideos(fetcher, 'https://www.youtube.com/@acme', { fetchedAt: 'now', signal: controller.signal })
    ).rejects.toThrow('cancelled');
    expect(signals).toEqual([controller.signal]);
  });

  it('reads the feed without a key and keeps only videos oEmbed confirms', async () => {
    const oembed = (id: string) =>
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
    const fetcher = fetcherFor({
      [`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`]: FEED,
      [oembed('v1')]: '{"title":"Add a meter in Acme"}'
    });

    const videos = await channelVideos(fetcher, `https://www.youtube.com/channel/${CHANNEL}`, { fetchedAt: 'now' });

    expect(videos.map((entry) => entry.id)).toEqual(['v1']);
    expect(videos[0].description).toContain('1:10 Add a meter');
  });

  it('falls back to the feed when the Data API channel request fails', async () => {
    const oembed = (id: string) =>
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
    const fetcher = fetcherFor({
      [`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`]: FEED,
      [oembed('v1')]: '{"title":"Add a meter in Acme"}'
    });

    const videos = await channelVideos(fetcher, `https://www.youtube.com/channel/${CHANNEL}`, {
      apiKey: 'k',
      fetchedAt: 'now'
    });

    expect(videos.map((entry) => entry.id)).toEqual(['v1']);
    expect(fetcher.requested).toContain(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`);
  });

  it('stops reading playlist pages when the page token repeats, and caps the pages read', async () => {
    const channels = JSON.stringify({ items: [{ contentDetails: { relatedPlaylists: { uploads: 'UUacme' } } }] });
    const playlist = (token: string) =>
      `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=UUacme&pageToken=${token}&key=k`;
    const repeated = fetcherFor({
      [`https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${CHANNEL}&key=k`]: channels,
      [playlist('')]: JSON.stringify({ items: [], nextPageToken: 'same' }),
      [playlist('same')]: JSON.stringify({ items: [], nextPageToken: 'same' })
    });
    const tokens = ['', ...Array.from({ length: 12 }, (_, index) => `t${index}`)];
    const endless = fetcherFor({
      [`https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${CHANNEL}&key=k`]: channels,
      ...Object.fromEntries(
        tokens.map((token, index) => [playlist(token), JSON.stringify({ items: [], nextPageToken: tokens[index + 1] })])
      )
    });

    expect(
      await channelVideos(repeated, `https://www.youtube.com/channel/${CHANNEL}`, { apiKey: 'k', fetchedAt: 'now' })
    ).toEqual([]);
    expect(repeated.requested.filter((url) => url.includes('/playlistItems'))).toHaveLength(2);

    expect(
      await channelVideos(endless, `https://www.youtube.com/channel/${CHANNEL}`, { apiKey: 'k', fetchedAt: 'now' })
    ).toEqual([]);
    expect(endless.requested.filter((url) => url.includes('/playlistItems'))).toHaveLength(10);
  });

  it('rejects with the signal reason when cancellation lands as a lookup succeeds', async () => {
    const controller = new AbortController();
    const fetcher: Fetcher = {
      async get(url: string): Promise<FetchResponse> {
        controller.abort(new Error('cancelled'));

        return { url, status: 404, body: '', headers: {}, redirects: [], truncated: false };
      }
    };

    await expect(
      channelVideos(fetcher, 'https://www.youtube.com/@acme', { fetchedAt: 'now', signal: controller.signal })
    ).rejects.toThrow('cancelled');
  });

  it('finds no videos, without failing, when robots.txt refuses the feed', async () => {
    const fetcher = {
      async get(url: string): Promise<FetchResponse> {
        throw new FetchError('robots-disallowed', url);
      }
    };

    expect(await channelVideos(fetcher, `https://www.youtube.com/channel/${CHANNEL}`, { fetchedAt: 'now' })).toEqual(
      []
    );
  });

  it('uses the Data API with a key and drops private and non-embeddable videos', async () => {
    const fetcher = fetcherFor({
      [`https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${CHANNEL}&key=k`]: JSON.stringify({
        items: [{ contentDetails: { relatedPlaylists: { uploads: 'UUacme' } } }]
      }),
      'https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=UUacme&pageToken=&key=k':
        JSON.stringify({ items: ['a', 'b', 'c'].map((videoId) => ({ contentDetails: { videoId } })) }),
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=a,b,c&key=k': JSON.stringify({
        items: [
          {
            id: 'a',
            snippet: { title: 'A', description: '', publishedAt: 'x' },
            status: { privacyStatus: 'public', embeddable: true }
          },
          {
            id: 'b',
            snippet: { title: 'B', description: '', publishedAt: 'x' },
            status: { privacyStatus: 'private', embeddable: true }
          },
          {
            id: 'c',
            snippet: { title: 'C', description: '', publishedAt: 'x' },
            status: { privacyStatus: 'public', embeddable: false }
          }
        ]
      })
    });

    const videos = await channelVideos(fetcher, `https://www.youtube.com/channel/${CHANNEL}`, {
      apiKey: 'k',
      fetchedAt: 'now'
    });

    expect(videos.map((entry) => entry.id)).toEqual(['a']);
  });

  it('matches a lesson to a video by its title or a chapter, and not on one shared word', () => {
    const videos = [
      video('v1', 'Acme product tour', '0:00 Welcome\n2:15 Add a meter to a building'),
      video('v2', 'Meter reading basics')
    ];

    expect(chapterTitles(videos[0].description)).toEqual(['Welcome', 'Add a meter to a building']);
    expect(matchVideo('Add a meter to a building', videos)?.video.id).toBe('v1');
    expect(matchVideo('Export a meter report', videos)).toBeNull();
  });
});

function lesson(blocks: CorpusBlock[]): BriefLesson {
  return {
    key: 'how',
    title: 'Add a meter',
    sources: [{ pageId: 'meters', url: 'https://acme.com/docs/meters', title: 'Meters', contentHash: 'h', blocks }]
  };
}

describe('withLessonMedia', () => {
  it('still adds an image that first appears as decoration', async () => {
    const result = await withLessonMedia(
      [],
      lesson([
        {
          id: 'm-0',
          kind: 'image',
          text: 'Settings icon',
          headingPath: [],
          imageUrl: 'https://acme.com/img/settings.png'
        },
        {
          id: 'm-1',
          kind: 'image',
          text: 'Settings screen',
          headingPath: [],
          imageUrl: 'https://acme.com/img/settings.png'
        }
      ]),
      { fetchedAt: 'now' }
    );

    expect(result.blocks).toMatchObject([{ type: 'image', alt: 'Settings screen' }]);
  });

  it('stops instead of dropping the video when the write is cancelled', async () => {
    const controller = new AbortController();
    controller.abort();

    const adding = withLessonMedia(
      [],
      lesson([{ id: 'm-0', kind: 'video', text: 'https://videos.example/embed/42', headingPath: [] }]),
      {
        fetchedAt: 'now',
        signal: controller.signal,
        videoInfo: async (_url, signal) => {
          signal?.throwIfAborted();

          return null;
        }
      }
    );

    await expect(adding).rejects.toThrow();
  });
});

describe('oembedInfo', () => {
  it('passes the signal to both requests', async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const fetcher: Fetcher = {
      async get(url: string, options?: FetchOptions): Promise<FetchResponse> {
        signals.push(options?.signal);
        const body = url.endsWith('/42')
          ? '<link type="application/json+oembed" href="https://videos.example/oembed?id=42">'
          : JSON.stringify({ type: 'video', title: 'Add a meter', provider_name: 'ExampleVideo' });

        return { url, status: 200, body, headers: {}, redirects: [], truncated: false };
      }
    };
    const signal = new AbortController().signal;

    await oembedInfo(fetcher, 'https://videos.example/embed/42', signal);

    expect(signals).toEqual([signal, signal]);
  });
});

const CHANNEL_FEED = `<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
  <entry><yt:videoId>v1</yt:videoId><title>Add a meter</title></entry>
  <entry><yt:videoId>v2</yt:videoId><title>Read a meter</title></entry>
  <entry><yt:videoId>v3</yt:videoId><title>Export readings</title></entry>
</feed>`;

describe('channel feed videos', () => {
  it('keeps the confirmed videos when one embeddability check fails', async () => {
    const fetcher = {
      async get(url: string): Promise<FetchResponse> {
        if (url.includes('watch%3Fv%3Dv2')) throw new FetchError('timeout', url);

        return {
          url,
          status: 200,
          body: url.includes('/feeds/') ? CHANNEL_FEED : '{}',
          headers: {},
          redirects: [],
          truncated: false
        };
      }
    };

    const videos = await channelVideos(fetcher, `https://www.youtube.com/channel/${CHANNEL}`, { fetchedAt: 'now' });

    expect(videos.map((video) => video.id)).toEqual(['v1', 'v3']);
  });
});

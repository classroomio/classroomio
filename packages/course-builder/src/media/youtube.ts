import * as cheerio from 'cheerio';

import type { Fetcher } from '../fetch/types';

export interface ChannelVideo {
  id: string;
  url: string;
  title: string;
  description: string;
  publishedAt: string | null;
  /** When this was read; YouTube's terms ask for stored data to be refreshed within 30 days. */
  fetchedAt: string;
}

const API = 'https://www.googleapis.com/youtube/v3';
const MAX_VIDEOS = 500;
const API_PAGE = 50;
/** The most playlist pages read for one channel, whatever the page tokens say. */
const MAX_PLAYLIST_PAGES = Math.ceil(MAX_VIDEOS / API_PAGE);

const CHANNEL_ID = /^UC[\w-]+$/;
const YOUTUBE_HOST = /^(?:www\.|m\.)?youtube\.com$/i;

async function getJson<Data>(fetcher: Fetcher, url: string, signal?: AbortSignal): Promise<Data | null> {
  const response = await fetcher.get(url, { accept: 'application/json', signal });
  if (response.status !== 200) return null;

  try {
    return JSON.parse(response.body) as Data;
  } catch {
    return null;
  }
}

/** The `UC…` id a YouTube `/channel/` URL names, or null for any other URL. */
function channelIdInUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!YOUTUBE_HOST.test(parsed.hostname)) return null;

  const [first, id] = parsed.pathname.split('/').filter(Boolean);

  return first === 'channel' && id && CHANNEL_ID.test(id) ? id : null;
}

/** The channel id (`UC…`) from a channel URL, reading the channel page when the URL names a handle or custom name. */
export async function channelIdOf(fetcher: Fetcher, channelUrl: string, signal?: AbortSignal): Promise<string | null> {
  const direct = channelIdInUrl(channelUrl);
  if (direct) return direct;

  const page = await fetcher.get(channelUrl, { signal });
  if (page.status !== 200) return null;

  const $ = cheerio.load(page.body);
  const canonical = $('link[rel="canonical"]').attr('href') ?? '';
  const fromMeta = ($('meta[itemprop="channelId"], meta[itemprop="identifier"]').attr('content') ?? '').trim();
  const fromCanonical = channelIdInUrl(canonical);
  if (fromCanonical) return fromCanonical;

  return CHANNEL_ID.test(fromMeta) ? fromMeta : null;
}

interface ApiList<Item> {
  items?: Item[];
  nextPageToken?: string;
}

/**
 * The channel's uploads through the YouTube Data API; null when a request fails, so the caller can fall back to the
 * feed. A channel that lists no uploads is an empty list, not a failure.
 */
async function apiVideos(
  fetcher: Fetcher,
  apiKey: string,
  channelId: string,
  fetchedAt: string,
  signal?: AbortSignal
): Promise<ChannelVideo[] | null> {
  const key = encodeURIComponent(apiKey);
  const channels = await getJson<ApiList<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }>>(
    fetcher,
    `${API}/channels?part=contentDetails&id=${encodeURIComponent(channelId)}&key=${key}`,
    signal
  );
  if (!channels) return null;

  const uploads = channels.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) return [];

  const ids: string[] = [];
  const seenTokens = new Set<string>();
  let pageToken = '';
  while (!seenTokens.has(pageToken) && seenTokens.size < MAX_PLAYLIST_PAGES) {
    seenTokens.add(pageToken);
    const page = await getJson<ApiList<{ contentDetails: { videoId: string } }>>(
      fetcher,
      `${API}/playlistItems?part=contentDetails&maxResults=${API_PAGE}&playlistId=${encodeURIComponent(uploads)}&pageToken=${encodeURIComponent(pageToken)}&key=${key}`,
      signal
    );
    if (!page) return null;

    ids.push(...(page.items ?? []).map((item) => item.contentDetails.videoId));
    pageToken = page.nextPageToken ?? '';
    if (!pageToken || ids.length >= MAX_VIDEOS) break;
  }

  const videos: ChannelVideo[] = [];
  for (let start = 0; start < ids.length; start += API_PAGE) {
    const pageIds = ids
      .slice(start, start + API_PAGE)
      .map(encodeURIComponent)
      .join(',');
    const details = await getJson<
      ApiList<{
        id: string;
        snippet: { title: string; description: string; publishedAt: string };
        status: { privacyStatus: string; embeddable: boolean };
      }>
    >(fetcher, `${API}/videos?part=snippet,status&id=${pageIds}&key=${key}`, signal);
    if (!details) return null;

    for (const item of details.items ?? []) {
      if (item.status.privacyStatus !== 'public' || !item.status.embeddable) continue;

      videos.push({
        id: item.id,
        url: `https://www.youtube.com/watch?v=${item.id}`,
        title: item.snippet.title,
        description: item.snippet.description,
        publishedAt: item.snippet.publishedAt,
        fetchedAt
      });
    }
  }

  return videos;
}

async function feedVideos(
  fetcher: Fetcher,
  channelId: string,
  fetchedAt: string,
  signal?: AbortSignal
): Promise<ChannelVideo[]> {
  const feed = await fetcher.get(
    `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
    {
      accept: 'application/atom+xml',
      signal
    }
  );
  if (feed.status !== 200) return [];

  const $ = cheerio.load(feed.body, { xml: true });
  const entries = $('entry')
    .toArray()
    .map((entry) => ({
      id: $(entry).find('yt\\:videoId').text().trim(),
      title: $(entry).find('title').first().text().trim(),
      description: $(entry).find('media\\:description').text().trim(),
      publishedAt: $(entry).find('published').text().trim() || null
    }))
    .filter((entry) => entry.id && entry.title);

  const videos: ChannelVideo[] = [];
  for (const entry of entries) {
    const url = `https://www.youtube.com/watch?v=${entry.id}`;
    const embeddable = await fetcher
      .get(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, {
        accept: 'application/json',
        signal
      })
      .catch((error: unknown) => {
        if (signal?.aborted) throw error;

        return null;
      });
    if (embeddable?.status === 200) videos.push({ ...entry, url, fetchedAt });
  }

  return videos;
}

/**
 * The public, embeddable videos of an organisation's own channel: through the YouTube Data API when there is a key,
 * else the channel feed (its latest 15) with each video confirmed embeddable through oEmbed. YouTube's robots.txt
 * refuses the feed to named crawlers, so without a key this is usually empty. Never an error, since videos are optional,
 * except that an aborted `signal` rejects with its reason.
 */
export async function channelVideos(
  fetcher: Fetcher,
  channelUrl: string,
  options: { apiKey?: string; fetchedAt: string; signal?: AbortSignal }
): Promise<ChannelVideo[]> {
  const { signal } = options;
  const unlessAborted =
    <T>(fallback: T) =>
    (error: unknown): T => {
      if (signal?.aborted) throw error;

      return fallback;
    };
  signal?.throwIfAborted();
  const channelId = await channelIdOf(fetcher, channelUrl, signal).catch(unlessAborted(null));
  signal?.throwIfAborted();
  if (!channelId) return [];

  if (options.apiKey) {
    const videos = await apiVideos(fetcher, options.apiKey, channelId, options.fetchedAt, signal).catch(
      unlessAborted(null)
    );
    signal?.throwIfAborted();
    if (videos) return videos;
  }

  const videos = await feedVideos(fetcher, channelId, options.fetchedAt, signal).catch(
    unlessAborted([] as ChannelVideo[])
  );
  signal?.throwIfAborted();

  return videos;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'your',
  'you',
  'how',
  'what',
  'from',
  'into',
  'about',
  'this',
  'that',
  'use',
  'using'
]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

/** Chapter titles from a description's `mm:ss Title` lines. */
export function chapterTitles(description: string): string[] {
  return description
    .split('\n')
    .map((line) => line.match(/^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s*[-–—]?\s*(.+)$/)?.[1]?.trim())
    .filter((title): title is string => !!title);
}

export interface VideoMatch {
  video: ChannelVideo;
  /** Share of the lesson title's words the video's title or chapters contain. */
  score: number;
}

export const MIN_VIDEO_MATCH = 0.75;

/**
 * The channel video that best fits a lesson: most of the lesson title's words (at least two) appear in the video's
 * title or one chapter. The checker confirms a match before it is used.
 */
export function matchVideo(lessonTitle: string, videos: ChannelVideo[]): VideoMatch | null {
  const wanted = [...new Set(words(lessonTitle))];
  if (wanted.length < 2) return null;

  let best: VideoMatch | null = null;
  for (const video of videos) {
    const candidates = [video.title, ...chapterTitles(video.description)].map((text) => new Set(words(text)));
    const found = Math.max(...candidates.map((candidate) => wanted.filter((word) => candidate.has(word)).length));
    const score = found / wanted.length;
    if (found >= 2 && score >= MIN_VIDEO_MATCH && (!best || score > best.score)) best = { video, score };
  }

  return best;
}

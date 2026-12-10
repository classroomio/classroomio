import { createClient, type RedisClientType } from 'redis';
import { env } from '../../config/env';
import { logRedisUnavailableOnce, redis } from './redis';

export type KbPageCommentStreamEventType =
  | 'thread_created'
  | 'reply'
  | 'thread_updated'
  | 'comment_updated'
  | 'comment_deleted';

export type KbPageCommentStreamEvent = {
  type: KbPageCommentStreamEventType;
  kbPageId: string;
  threadId?: string;
  commentId?: string;
};

export function getKbPageCommentsChannel(kbPageId: string) {
  return `kbPage:${kbPageId}:comments`;
}

let subscriberClient: RedisClientType | null = null;

async function getSubscriberClient(): Promise<RedisClientType | null> {
  if (!env.REDIS_URL) {
    return null;
  }

  if (subscriberClient?.isOpen) {
    return subscriberClient;
  }

  try {
    subscriberClient = createClient({ url: env.REDIS_URL });
    subscriberClient.on('error', (error) => {
      logRedisUnavailableOnce('Redis subscriber unavailable', error);
    });
    await subscriberClient.connect();

    return subscriberClient;
  } catch (error) {
    logRedisUnavailableOnce('Redis subscriber connection failed', error);
    subscriberClient = null;

    return null;
  }
}

export async function publishKbPageCommentEvent(
  kbPageId: string,
  event: Omit<KbPageCommentStreamEvent, 'kbPageId'>
): Promise<void> {
  if (!env.REDIS_URL || !redis.isOpen) {
    return;
  }

  try {
    await redis.publish(getKbPageCommentsChannel(kbPageId), JSON.stringify({ ...event, kbPageId }));
  } catch (error) {
    console.error('publishKbPageCommentEvent error:', error);
  }
}

export async function subscribeKbPageCommentEvents(
  kbPageId: string,
  onMessage: (event: KbPageCommentStreamEvent) => void
): Promise<() => Promise<void>> {
  const client = await getSubscriberClient();

  if (!client) {
    return async () => {};
  }

  const channel = getKbPageCommentsChannel(kbPageId);

  const handler = (message: string) => {
    try {
      onMessage(JSON.parse(message) as KbPageCommentStreamEvent);
    } catch (error) {
      console.error('subscribeKbPageCommentEvents parse error:', error);
    }
  };

  await client.subscribe(channel, handler);

  return async () => {
    await client.unsubscribe(channel, handler);
  };
}

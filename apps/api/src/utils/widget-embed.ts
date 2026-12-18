import { env } from '@cio/core/config/env';
import { EMBED_PUBLIC_BASE_URL, getEmbedBaseUrl } from '@cio/utils/constants';

const LOCAL_EMBED_BASE_URL = 'http://localhost:5180';

/** The origin widget embed scripts load from: `PUBLIC_EMBED_BASE_URL`, else the local or hosted default. */
export function resolveEmbedBaseUrl(): string {
  return getEmbedBaseUrl(
    env.PUBLIC_EMBED_BASE_URL || (env.NODE_ENV === 'development' ? LOCAL_EMBED_BASE_URL : EMBED_PUBLIC_BASE_URL)
  );
}

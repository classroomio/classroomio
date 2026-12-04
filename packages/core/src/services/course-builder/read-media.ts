import type { CaptionsProvider, PdfTextExtractor } from '@cio/course-builder';
import { getYoutubeVideoId } from '@cio/utils/functions/youtube';

import { env } from '../../config/env';
import { fetchAndCacheYoutubeCaptions } from '../youtube-captions';
import { isCaptionProviderConfigured } from '../youtube-captions/policy';
import type { YoutubeCaptionBudget } from '../youtube-captions/types';

const PDF_EXTRACT_TIMEOUT_MS = 20_000;

/**
 * Reads the text of a PDF with `pdf-parse`, the extractor the agent's document uploads use. Gives up after
 * `PDF_EXTRACT_TIMEOUT_MS`, or when `signal` aborts.
 */
export const extractPdfText: PdfTextExtractor = async (bytes, options) => {
  const pdfParse = (await import('pdf-parse')).default;
  const timeout = AbortSignal.timeout(PDF_EXTRACT_TIMEOUT_MS);
  const stop = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  stop.throwIfAborted();
  const result = await untilAborted(pdfParse(bytes), stop);

  return result.text;
};

/** Settles as `work` does, or rejects with the signal's reason as soon as it aborts. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    work.catch(() => undefined);
    return Promise.reject(signal.reason);
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      }
    );
  });
}

/**
 * The captions of a YouTube video found on a page, through the platform's captions provider and cache, asked in the
 * first of `languages()`. A build pays for them from its own `budget`, not the organisation's AI balance, so neither
 * the plan nor the balance gates them. Undefined when no provider key is configured, so videos are then only embedded.
 * A video the budget cannot cover, or the provider refuses, has no captions and is skipped. An aborted `signal` ends
 * the wait and stops a provider call not yet sent, freeing its reservation; one already sent still completes, is
 * charged and is cached.
 */
export function captionsProviderFor(
  budget: YoutubeCaptionBudget,
  languages: () => Promise<string[]>
): CaptionsProvider | undefined {
  const apiKey = env.SUPADATA_API_KEY;
  if (!isCaptionProviderConfigured() || !apiKey) return undefined;

  return async ({ url, title }, options) => {
    const youtubeVideoId = getYoutubeVideoId(url);
    if (!youtubeVideoId) return null;

    const canonicalUrl = `https://www.youtube.com/watch?v=${youtubeVideoId}`;
    const preferredLanguages = await languages();
    options?.signal?.throwIfAborted();
    const fetching = fetchAndCacheYoutubeCaptions({
      youtubeVideoId,
      canonicalUrl,
      preferredLanguages,
      apiKey,
      billing: { budget },
      signal: options?.signal
    });
    const outcome = options?.signal ? await untilAborted(fetching, options.signal) : await fetching;
    if ('unavailable' in outcome) return null;

    return { url: canonicalUrl, title, text: outcome.text, language: outcome.language };
  };
}

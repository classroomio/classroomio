import { BaseApi, classroomio } from '$lib/utils/services/api';
import type { SendKbPageFeedbackRequest } from '../utils/types';

const VISITOR_KEY_STORAGE = 'cio_kb_visitor';
const ANSWER_STORAGE_PREFIX = 'cio_kb_feedback:';

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function readVisitorKey(): string {
  const stored = readStorage(VISITOR_KEY_STORAGE);
  if (stored) return stored;

  const visitorKey = crypto.randomUUID();
  writeStorage(VISITOR_KEY_STORAGE, visitorKey);

  return visitorKey;
}

/** One page's "Did this answer your question?" state; the answer is remembered on this device. */
export class KbSiteFeedbackApi extends BaseApi {
  answer = $state<boolean | null>(null);

  restore(kbPageId: string) {
    const stored = readStorage(`${ANSWER_STORAGE_PREFIX}${kbPageId}`);
    this.answer = stored === null ? null : stored === 'yes';
  }

  async send(params: { siteName: string; kbPageId: string; kbPageSlug: string; helpful: boolean }) {
    const previous = this.answer;
    this.answer = params.helpful;

    const visitorKey = readVisitorKey();
    const result = await this.execute<SendKbPageFeedbackRequest>({
      requestFn: () =>
        classroomio['org-site'].kb[':kbPageSlug'].feedback.$post({
          param: { kbPageSlug: params.kbPageSlug },
          query: { siteName: params.siteName },
          json: { visitorKey, helpful: params.helpful }
        }),
      logContext: 'sending help page feedback',
      onSuccess: () => {
        writeStorage(`${ANSWER_STORAGE_PREFIX}${params.kbPageId}`, params.helpful ? 'yes' : 'no');
      },
      onError: () => {
        this.answer = previous;
      }
    });

    return Boolean(result);
  }
}

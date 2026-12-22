import { BaseApi, classroomio } from '$lib/utils/services/api';
import type { PublicKbSearchHit, SearchPublicKbRequest } from '../utils/types';

/** One search box's state; each box owns an instance so the header and hero searches stay independent. */
export class KbSiteSearchApi extends BaseApi {
  results = $state<PublicKbSearchHit[]>([]);
  query = $state('');
  #controller: AbortController | null = null;

  async search(siteName: string, query: string) {
    this.#controller?.abort();
    this.query = query;

    if (!query) {
      this.results = [];
      return;
    }

    const controller = new AbortController();
    this.#controller = controller;

    await this.execute<SearchPublicKbRequest>({
      requestFn: () =>
        classroomio['org-site'].kb.search.pages.$get(
          { query: { siteName, q: query } },
          { init: { signal: controller.signal } }
        ),
      logContext: 'searching the help center',
      onSuccess: (result) => {
        if (controller.signal.aborted) return;

        this.results = result.data;
      },
      onError: () => {
        this.results = [];
      }
    });
  }
}

import { BaseApi, classroomio } from '$lib/utils/services/api';
import type { AskKbRequest, AskKbSiteRequest, GetKbAskAvailabilityRequest, KbAskAnswer } from '../utils/types';

/** Whether the server lets help-site visitors outside the organization use Ask AI. Read once per session. */
class KbAskAvailabilityApi extends BaseApi {
  anonymousEnabled = $state(false);
  loaded = $state(false);
  #pending: Promise<unknown> | null = null;

  async ensureLoaded() {
    if (this.loaded) return;

    this.#pending ??= this.execute<GetKbAskAvailabilityRequest>({
      requestFn: () => classroomio.kb.ask.$get(),
      logContext: 'checking Ask AI availability',
      onSuccess: (result) => {
        this.anonymousEnabled = result.data.anonymousEnabled;
        this.loaded = true;
      }
    }).finally(() => {
      this.#pending = null;
    });

    await this.#pending;
  }
}

export const kbAskAvailability = new KbAskAvailabilityApi();

/** One Ask AI conversation turn; each palette owns an instance so a new question drops the previous answer. */
export class KbAskApi extends BaseApi {
  answer = $state<KbAskAnswer | null>(null);
  question = $state<string | null>(null);
  #controller: AbortController | null = null;

  async ask(question: string) {
    const controller = this.#begin(question);

    await this.execute<AskKbRequest>({
      requestFn: () => classroomio.kb.ask.$post({ json: { question } }, { init: { signal: controller.signal } }),
      logContext: 'asking the knowledge base',
      onSuccess: (result) => {
        if (!controller.signal.aborted) this.answer = result.data;
      }
    });
  }

  async askSite(siteName: string, question: string) {
    const controller = this.#begin(question);

    await this.execute<AskKbSiteRequest>({
      requestFn: () =>
        classroomio['org-site'].kb.ask.$post(
          { query: { siteName }, json: { question } },
          { init: { signal: controller.signal } }
        ),
      logContext: 'asking the help center',
      onSuccess: (result) => {
        if (!controller.signal.aborted) this.answer = result.data;
      }
    });
  }

  clear() {
    this.#controller?.abort();
    this.#controller = null;
    this.question = null;
    this.answer = null;
    this.reset();
  }

  #begin(question: string) {
    this.#controller?.abort();
    const controller = new AbortController();
    this.#controller = controller;
    this.question = question;
    this.answer = null;

    return controller;
  }
}

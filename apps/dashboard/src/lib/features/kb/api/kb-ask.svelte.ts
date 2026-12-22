import { BaseApi, classroomio } from '$lib/utils/services/api';
import type { AskKbRequest, AskKbSiteRequest, KbAskAnswer } from '../utils/types';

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

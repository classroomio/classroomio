import type { TLessonVideoLanguage } from '@cio/utils/validation/lesson-video';

import { BaseApi, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';

import type {
  AddedFollowUp,
  AskQuestionRequest,
  DigDeeperFailure,
  DigDeeperLesson,
  DigDeeperQuestion,
  DigDeeperState,
  DigDeeperStep,
  GetDigDeeperRequest,
  GetSuggestionsRequest,
  LessonVideoMoment,
  OpenAddedFollowUpRequest,
  OpenedFollowUp,
  OpenFollowUpRequest,
  SceneSuggestions
} from '../utils/dig-deeper-types';
import { toFailure } from '../utils/dig-deeper-utils';

/** One student's questions about the video of one lesson. */
export class DigDeeperApi extends BaseApi {
  state = $state<DigDeeperState | null>(null);
  suggestions = $state<SceneSuggestions[] | null>(null);
  step = $state<DigDeeperStep>('ask');
  failure = $state<DigDeeperFailure | null>(null);
  current = $state<DigDeeperQuestion | null>(null);
  pending = $state('');
  opened = $state<OpenedFollowUp | null>(null);
  openingId = $state<string | null>(null);

  /** Grow with every question or follow-up that starts or is left, so a late answer for an earlier one is dropped. */
  private askCount = 0;
  private openCount = 0;

  private readonly routes = classroomio.course[':courseId'].lesson[':lessonId']['dig-deeper'];

  constructor(
    private readonly lesson: DigDeeperLesson,
    private readonly language: TLessonVideoLanguage,
    private readonly assetId?: string
  ) {
    super();
  }

  private get video() {
    return { language: this.language, ...(this.assetId ? { assetId: this.assetId } : {}) };
  }

  async load() {
    await this.execute<GetDigDeeperRequest>({
      requestFn: () => this.routes.$get({ param: this.lesson, query: this.video }),
      logContext: 'reading questions about a lesson video',
      onSuccess: (response) => {
        this.state = response.data;
      }
    });
  }

  async loadSuggestions() {
    if (this.suggestions) return;

    await this.execute<GetSuggestionsRequest>({
      requestFn: () => this.routes.suggestions.$get({ param: this.lesson, query: this.video }),
      logContext: 'reading suggested questions',
      onSuccess: (response) => {
        this.suggestions = response.data;
      },
      onError: () => {
        this.suggestions = [];
      }
    });
  }

  startOver() {
    this.askCount += 1;
    this.step = 'ask';
    this.failure = null;
    this.current = null;
    this.pending = '';
  }

  show(question: DigDeeperQuestion) {
    this.startOver();
    this.current = question;
    this.step = 'answer';
  }

  /** Asks a question. Returns false when it failed or the student went on before the answer came; it is then only kept in their list. */
  async ask(question: string, moment: LessonVideoMoment): Promise<boolean> {
    if (this.step === 'looking') return false;

    this.startOver();
    const thisAsk = this.askCount;
    this.pending = question;
    this.step = 'looking';

    await this.execute<AskQuestionRequest>({
      requestFn: () =>
        this.routes.questions.$post({
          param: this.lesson,
          json: {
            question,
            ...this.video,
            sceneIndex: moment.sceneIndex,
            segmentIndex: moment.segmentIndex,
            positionMs: Math.round(moment.timeMs)
          }
        }),
      logContext: 'asking about a lesson video',
      onSuccess: ({ data }) => {
        const others = (this.state?.questions ?? []).filter(({ id }) => id !== data.question.id);
        if (this.state) this.state = { ...this.state, left: data.left, questions: [data.question, ...others] };
        if (thisAsk !== this.askCount) return;

        this.current = data.question;
        this.step = 'answer';
      },
      onError: (error) => {
        if (thisAsk !== this.askCount) return;

        this.failure = toFailure(error, 'answer');
        this.step = 'ask';
        this.closeWhatFailed();
      }
    });

    return thisAsk === this.askCount && !this.failure;
  }

  /**
   * Opens the follow-up of a question, which is made first when it has none. Returns false when the student
   * went back to the lesson before it was ready; it is then only kept in their list.
   */
  async openFollowUp(question: DigDeeperQuestion): Promise<boolean> {
    if (this.openingId) return false;

    this.askCount += 1;
    this.openCount += 1;
    const thisOpening = this.openCount;
    this.failure = null;
    this.current = question;
    this.step = 'drawing';
    this.openingId = question.id;

    await this.execute<OpenFollowUpRequest>({
      requestFn: () =>
        this.routes.questions[':questionId'].video.$post({ param: { ...this.lesson, questionId: question.id } }),
      logContext: 'opening a follow-up',
      onSuccess: ({ data }) => {
        const { left, ...media } = data;
        if (thisOpening === this.openCount)
          this.opened = { ...media, title: question.question, isChecked: question.isChecked };
        if (!this.state) return;

        const questions = this.state.questions.map((own) =>
          own.id === question.id ? { ...own, hasVideo: true } : own
        );
        this.state = { ...this.state, left, questions };
      },
      onError: (error) => {
        if (thisOpening !== this.openCount) return;

        this.failure = toFailure(error, 'video');
        this.closeWhatFailed();
        if (this.failure !== 'limit' || !this.state) return;

        this.failure = null;
        this.state = { ...this.state, left: { ...this.state.left, videos: 0 } };
      }
    });

    if (thisOpening !== this.openCount) return false;

    this.openingId = null;
    this.step = 'answer';

    return true;
  }

  /** Takes back what the account no longer offers, so it is not offered again after the message is gone. */
  private closeWhatFailed() {
    if (!this.state) return;

    if (this.failure === 'off') this.state = { ...this.state, canAsk: false };
    if (this.failure === 'organization_video_limit')
      this.state = { ...this.state, left: { ...this.state.left, hasAccountVideos: false } };
  }

  async openAdded(followUp: AddedFollowUp) {
    if (this.openingId) return;

    this.openCount += 1;
    const thisOpening = this.openCount;
    this.openingId = followUp.id;

    await this.execute<OpenAddedFollowUpRequest>({
      requestFn: () => this.routes.added[':followUpId'].$get({ param: { ...this.lesson, followUpId: followUp.id } }),
      logContext: 'opening a follow-up of the lesson',
      onSuccess: ({ data }) => {
        if (thisOpening === this.openCount) this.opened = { ...data, title: followUp.title, isChecked: true };
      },
      onError: () => snackbar.error('lesson_video.dig_deeper.failure.video')
    });

    if (thisOpening === this.openCount) this.openingId = null;
  }

  closeFollowUp() {
    this.openCount += 1;
    this.openingId = null;
    this.opened = null;
  }
}

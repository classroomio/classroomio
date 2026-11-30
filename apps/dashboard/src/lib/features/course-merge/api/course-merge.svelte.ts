import { BaseApi, classroomio } from '$lib/utils/services/api';

import type {
  CourseMergeActions,
  CourseMergeHistoryEntry,
  CourseMergePlan,
  CourseMergeRevertPreview,
  CourseMergeSelection,
  CourseMergeStartInput,
  CourseMergeStatus,
  CourseMergeSuggestion,
  GetCourseMergeHistoryRequest,
  GetCourseMergeRequest,
  GetCourseMergeRevertPreviewRequest,
  GetCourseMergeSuggestionsRequest,
  PlanCourseMergeRequest,
  RevertCourseMergeRequest,
  StartCourseMergeRequest
} from '../utils/types';

const POLL_INTERVAL_MS = 1500;
const FINISHED_STATUSES = new Set(['COMPLETED', 'FAILED', 'REVERTED', 'FINALIZED']);

/** Course merging: suggestions, the plan, the running merge and its undo. */
export class CourseMergeApi extends BaseApi {
  /** Null until the first response arrives. */
  suggestions = $state<CourseMergeSuggestion[] | null>(null);
  plan = $state<CourseMergePlan | null>(null);
  isPlanning = $state(false);
  merge = $state<CourseMergeStatus | null>(null);
  isStarting = $state(false);
  history = $state<CourseMergeHistoryEntry[] | null>(null);
  revertPreview = $state<CourseMergeRevertPreview | null>(null);
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private planRequest = 0;

  async loadSuggestions() {
    await this.execute<GetCourseMergeSuggestionsRequest>({
      requestFn: () => classroomio.course.merge.suggestions.$get(),
      logContext: 'loading course merge suggestions',
      onSuccess: (response) => {
        this.suggestions = response.data;
      },
      onError: () => {
        this.suggestions = [];
      }
    });
  }

  /** Re-plans the merge; only the latest call's result is kept. */
  async loadPlan(selection: CourseMergeSelection, actions: CourseMergeActions) {
    const request = ++this.planRequest;
    this.isPlanning = true;

    try {
      await this.execute<PlanCourseMergeRequest>({
        requestFn: () => classroomio.course.merge.plan.$post({ json: { selection, actions } }),
        logContext: 'planning course merge',
        onSuccess: (response) => {
          if (request === this.planRequest) this.plan = response.data;
        }
      });
    } finally {
      if (request === this.planRequest) this.isPlanning = false;
    }
  }

  clearPlan() {
    this.planRequest += 1;
    this.plan = null;
    this.isPlanning = false;
  }

  /** Queues the merge and follows its progress until it finishes. Returns false when it could not start. */
  async start(input: CourseMergeStartInput): Promise<boolean> {
    this.isStarting = true;

    try {
      const response = await this.execute<StartCourseMergeRequest>({
        requestFn: () => classroomio.course.merge.$post({ json: input }),
        logContext: 'starting course merge',
        onSuccess: (result) => {
          this.merge = result.data;
        }
      });
      if (!response) return false;

      this.follow(response.data.id);
      return true;
    } finally {
      this.isStarting = false;
    }
  }

  /** Polls a merge until it reaches a finished status. */
  follow(mergeId: string) {
    this.stopFollowing();

    const tick = async () => {
      await this.execute<GetCourseMergeRequest>({
        requestFn: () => classroomio.course.merge[':mergeId'].$get({ param: { mergeId } }),
        logContext: 'loading course merge',
        onSuccess: (response) => {
          this.merge = response.data;
        }
      });

      if (this.merge && FINISHED_STATUSES.has(this.merge.status)) return;

      this.pollTimer = setTimeout(tick, POLL_INTERVAL_MS);
    };

    void tick();
  }

  stopFollowing() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  async loadHistory(courseId: string) {
    await this.execute<GetCourseMergeHistoryRequest>({
      requestFn: () => classroomio.course.merge.course[':courseId'].$get({ param: { courseId } }),
      logContext: 'loading course merge history',
      onSuccess: (response) => {
        this.history = response.data;
      },
      onError: () => {
        this.history = [];
      }
    });
  }

  async loadRevertPreview(mergeId: string) {
    this.revertPreview = null;

    await this.execute<GetCourseMergeRevertPreviewRequest>({
      requestFn: () => classroomio.course.merge[':mergeId']['revert-preview'].$get({ param: { mergeId } }),
      logContext: 'previewing course merge undo',
      onSuccess: (response) => {
        this.revertPreview = response.data;
      }
    });
  }

  /** Queues the undo and follows it. Returns false when it could not start. */
  async revert(mergeId: string): Promise<boolean> {
    const response = await this.execute<RevertCourseMergeRequest>({
      requestFn: () => classroomio.course.merge[':mergeId'].revert.$post({ param: { mergeId } }),
      logContext: 'undoing course merge',
      onSuccess: (result) => {
        this.merge = result.data;
      }
    });
    if (!response) return false;

    this.follow(mergeId);
    return true;
  }

  reset() {
    super.reset();
    this.stopFollowing();
    this.clearPlan();
    this.merge = null;
    this.revertPreview = null;
  }
}

export const courseMergeApi = /* @__PURE__ */ new CourseMergeApi();

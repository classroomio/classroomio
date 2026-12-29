import { get } from 'svelte/store';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { currentOrg } from '$lib/utils/store/org';
import { isListFor, type ListScope } from '$lib/utils/functions/list-scope';
import { shareInFlight } from '$lib/utils/functions/share-in-flight';
import type {
  TAiKbPageCommentReview,
  TCreateKbPageCommentThread,
  TUpdateKbPageCommentThread
} from '@cio/utils/validation/kb';
import type {
  AiKbPageCommentReviewRequest,
  AiKbPageCommentReviewResult,
  CreateKbPageCommentReplyRequest,
  CreateKbPageCommentThreadRequest,
  DeleteKbPageCommentRequest,
  KbMentionMember,
  ListKbMentionMembersRequest,
  ListKbPageCommentThreadsRequest,
  KbPageCommentThread,
  UpdateKbPageCommentRequest,
  UpdateKbPageCommentThreadRequest,
  KbPageResponseData
} from '../utils/types';

class KbPageCommentsApi extends BaseApiWithErrors {
  threads = $state<KbPageCommentThread[]>([]);
  activeKbPageId = $state<string | null>(null);
  mentionMembers = $state<KbMentionMember[]>([]);
  private mentionMembersScope: ListScope | null = null;

  /** Loads the admins and tutors a comment can mention, once per organization; concurrent callers share one request. */
  async ensureMentionMembers() {
    const orgId = get(currentOrg).id;
    if (!orgId || isListFor(this.mentionMembersScope, { orgId, query: '' })) return;

    if (this.mentionMembersScope?.orgId !== orgId) {
      this.mentionMembers = [];
      this.mentionMembersScope = null;
    }

    await shareInFlight(`kb-mention-members:${orgId}`, () =>
      this.execute<ListKbMentionMembersRequest>({
        requestFn: () => classroomio.kb['mention-members'].$get(),
        logContext: 'listKbMentionMembers',
        onSuccess: (result) => {
          if (get(currentOrg).id !== orgId) return;

          this.mentionMembers = result.data;
          this.mentionMembersScope = { orgId, query: '' };
        }
      })
    );
  }

  async listThreads(kbPageId: string) {
    this.activeKbPageId = kbPageId;

    await this.execute<ListKbPageCommentThreadsRequest>({
      requestFn: () => classroomio.kb[':kbPageId']['comment-threads'].$get({ param: { kbPageId } }),
      onSuccess: (result) => {
        this.threads = result.data;
      },
      logContext: 'listKbPageCommentThreads',
      onError: () => {
        this.threads = [];
      }
    });
  }

  async createThread(kbPageId: string, payload: TCreateKbPageCommentThread) {
    let created = null as KbPageResponseData<CreateKbPageCommentThreadRequest> | null;

    await this.execute<CreateKbPageCommentThreadRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['comment-threads'].$post({
          param: { kbPageId },
          json: payload
        }),
      onSuccess: (result) => {
        created = result.data;
        this.threads = [...this.threads.filter((thread) => thread.id !== result.data.id), result.data].sort(
          (left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
        );
      },
      logContext: 'createKbPageCommentThread'
    });

    return created;
  }

  async reviewWithAi(kbPageId: string, payload: TAiKbPageCommentReview) {
    let result = null as AiKbPageCommentReviewResult | null;

    await this.execute<AiKbPageCommentReviewRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['comment-threads']['ai-review'].$post({
          param: { kbPageId },
          json: payload
        }),
      onSuccess: (response) => {
        result = response.data;
        this.threads = response.data.threads;
      },
      logContext: 'aiKbPageCommentReview'
    });

    return result;
  }

  async addReply(kbPageId: string, threadId: string, body: string) {
    await this.execute<CreateKbPageCommentReplyRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['comment-threads'][':threadId'].replies.$post({
          param: { kbPageId, threadId },
          json: { body }
        }),
      onSuccess: (result) => {
        if (result.data.thread) {
          this.threads = this.threads.map((thread) => (thread.id === threadId ? result.data.thread! : thread));
        }
      },
      logContext: 'createKbPageCommentReply'
    });
  }

  async updateThreadStatus(kbPageId: string, threadId: string, payload: TUpdateKbPageCommentThread) {
    let updated = null as KbPageResponseData<UpdateKbPageCommentThreadRequest> | null;

    await this.execute<UpdateKbPageCommentThreadRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['comment-threads'][':threadId'].$patch({
          param: { kbPageId, threadId },
          json: payload
        }),
      onSuccess: (result) => {
        updated = result.data;
        this.threads = this.threads.map((thread) => (thread.id === threadId ? { ...thread, ...result.data } : thread));
      },
      logContext: 'updateKbPageCommentThread'
    });

    return updated;
  }

  async updateComment(kbPageId: string, commentId: string, body: string) {
    await this.execute<UpdateKbPageCommentRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['comments'][':commentId'].$patch({
          param: { kbPageId, commentId },
          json: { body }
        }),
      onSuccess: (result) => {
        if (result.data.thread) {
          this.threads = this.threads.map((thread) =>
            thread.id === result.data.thread!.id ? result.data.thread! : thread
          );
        }
      },
      logContext: 'updateKbPageComment'
    });
  }

  async deleteComment(kbPageId: string, commentId: string) {
    await this.execute<DeleteKbPageCommentRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['comments'][':commentId'].$delete({
          param: { kbPageId, commentId }
        }),
      onSuccess: (result) => {
        if (result.data.thread) {
          this.threads = this.threads.map((thread) =>
            thread.id === result.data.thread!.id ? result.data.thread! : thread
          );
        }
      },
      logContext: 'deleteKbPageComment'
    });
  }

  reset() {
    this.threads = [];
    this.activeKbPageId = null;
  }
}

export const kbPageCommentsApi = new KbPageCommentsApi();

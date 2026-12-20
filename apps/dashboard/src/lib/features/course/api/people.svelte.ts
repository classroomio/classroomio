import type {
  AddPeopleRequest,
  CourseInviteLink,
  CreateCourseInviteLinkRequest,
  CreateStudentInvitePayload,
  CreateStudentInviteRequest,
  DeletePeopleRequest,
  GetCourseInviteLinkRequest,
  GetStudentInviteAuditRequest,
  GetUserCourseAnalyticsRequest,
  ListStudentInvitesRequest,
  ListPeopleRequest,
  ListPeopleQuery,
  ResendCourseInviteRequest,
  ResetMemberCourseProgressRequest,
  RevokeStudentInviteRequest,
  ToggleCourseInviteLinkRequest,
  UpdatePeopleRequest
} from '../utils/types';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';

import { toPeopleRequestQuery } from '$features/course/utils/people-utils';

import type { TAddCourseMembers } from '@cio/utils/validation/course/people';
import { t } from '$lib/utils/functions/translations';
import { snackbar } from '$features/ui/snackbar/store';
import { showLimitReachedPromptForError } from '$features/ui/utils/limit-reached-utils';

/**
 * API class for course members operations
 */
export class PeopleApi extends BaseApiWithErrors {
  inviteLink = $state<CourseInviteLink>(null);
  /** Which course `inviteLink` belongs to, so stale responses can be discarded. */
  activeInviteLinkCourseId = $state<string | null>(null);
  private inviteLinkRequestSeq = 0;

  /**
   * Lists all course members for a course
   * @param courseId Course ID
   * @returns Array of course members with profile data
   */
  async list(courseId: string, query: ListPeopleQuery) {
    const requestQuery = toPeopleRequestQuery(query);

    return this.execute<ListPeopleRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'].$get({
          param: { courseId },
          query: requestQuery
        }),
      logContext: 'listing course members',
      onSuccess: (response) => {
        if (response.data) {
          this.success = true;
          this.errors = {};
        }
      },
      onError: () => {
        snackbar.error('Failed to list course members');
      }
    });
  }

  /**
   * Adds course members to a course
   * @param courseId Course ID
   * @param members Array of members to add
   * @returns Array of created members or null on error
   */
  async add(courseId: string, members: TAddCourseMembers) {
    await this.execute<AddPeopleRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'].$post({
          param: { courseId },
          json: members
        }),
      logContext: 'adding course members',
      onSuccess: (response) => {
        if (response.data) {
          const count = Array.isArray(response.data) ? response.data.length : 1;
          snackbar.success(t.get('course.navItem.people.invite_modal.members_added', { count }));
          this.success = true;
          this.errors = {};
        }
      },
      onError: () => {
        snackbar.error('Failed to add course members');
      }
    });
  }

  /**
   * Creates a secure student invite link for a course
   * @param courseId Course ID
   * @param payload Invite settings
   * @returns Invite data including inviteLink
   */
  async createStudentInvite(courseId: string, payload: CreateStudentInvitePayload) {
    const result = await this.execute<CreateStudentInviteRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'].$post({
          param: { courseId },
          json: payload
        }),
      logContext: 'creating student invite',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (result) => {
        if (showLimitReachedPromptForError(result)) return;

        if (result.field) {
          this.errors[result.field] = result.message;
        } else {
          this.errors.general = result.message;
        }
        snackbar.error(result.message || 'snackbar.something');
      }
    });

    return result?.data;
  }

  /**
   * Lists secure student invites for a course
   * @param courseId Course ID
   */
  async listStudentInvites(courseId: string) {
    const result = await this.execute<ListStudentInvitesRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'].$get({
          param: { courseId }
        }),
      logContext: 'listing student invites',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: () => {
        snackbar.error('Failed to list invites');
      }
    });

    return result?.data;
  }

  /**
   * Sends one email a fresh link to their organization invite with this course on it.
   */
  async resendCourseInvite(courseId: string, email: string, sendEmail = true) {
    const result = await this.execute<ResendCourseInviteRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites']['resend'].$post({
          param: { courseId },
          json: { email, sendEmail }
        }),
      logContext: 'resending course invite',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
        snackbar.success('audience.invite.resend_snackbar_success');
      },
      onError: (error) => {
        snackbar.error(error.message || 'snackbar.something');
      }
    });

    return result?.data;
  }

  /**
   * Revokes a secure student invite
   * @param courseId Course ID
   * @param inviteId Invite ID
   */
  async revokeStudentInvite(courseId: string, inviteId: string) {
    const result = await this.execute<RevokeStudentInviteRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'][':inviteId']['revoke'].$post({
          param: { courseId, inviteId }
        }),
      logContext: 'revoking student invite',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: () => {
        snackbar.error('Failed to revoke invite');
      }
    });

    return result?.data;
  }

  /**
   * Removes this course from an invited person's organization invite, or revokes their legacy course invite.
   */
  async revokePersonInvitation(courseId: string, inviteId: string) {
    const result = await this.execute<RevokeStudentInviteRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'][':inviteId']['revoke'].$post({
          param: { courseId, inviteId }
        }),
      logContext: 'revoking course invitation',
      onSuccess: () => {
        this.success = true;
        snackbar.success('audience.invite.revoke_course_snackbar_success');
      },
      onError: (error) => {
        snackbar.error(error.message || 'snackbar.something');
      }
    });

    return result?.data;
  }

  /**
   * Loads invite audit events for one invite
   * @param courseId Course ID
   * @param inviteId Invite ID
   */
  async getStudentInviteAudit(courseId: string, inviteId: string) {
    const result = await this.execute<GetStudentInviteAuditRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'][':inviteId']['audit'].$get({
          param: { courseId, inviteId }
        }),
      logContext: 'loading invite audit',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: () => {
        snackbar.error('Failed to load invite audit');
      }
    });

    return result?.data;
  }

  /** Discards responses for a course that is no longer active, or a superseded request. */
  private applyInviteLink(courseId: string, seq: number, invite: CourseInviteLink) {
    if (this.activeInviteLinkCourseId !== courseId) return;
    if (seq !== this.inviteLinkRequestSeq) return;

    this.inviteLink = invite;
  }

  /** Points the state at a course, clearing any link held for a previous one. */
  private beginInviteLinkRequest(courseId: string): number {
    if (this.activeInviteLinkCourseId !== courseId) {
      this.activeInviteLinkCourseId = courseId;
      this.inviteLink = null;
    }

    this.inviteLinkRequestSeq += 1;

    return this.inviteLinkRequestSeq;
  }

  /** Loads the course's share link without creating one. */
  async getInviteLink(courseId: string) {
    const seq = this.beginInviteLinkRequest(courseId);

    await this.execute<GetCourseInviteLinkRequest>({
      requestFn: () => classroomio.course[':courseId']['invites']['link'].$get({ param: { courseId } }),
      logContext: 'loading course invite link',
      onSuccess: (result) => this.applyInviteLink(courseId, seq, result.data),
      onError: () => snackbar.error('invite_link.load_failed')
    });
  }

  /** Returns the course's share link, creating it on first call. */
  async generateInviteLink(courseId: string) {
    const seq = this.beginInviteLinkRequest(courseId);

    await this.execute<CreateCourseInviteLinkRequest>({
      requestFn: () => classroomio.course[':courseId']['invites']['link'].$post({ param: { courseId } }),
      logContext: 'creating course invite link',
      onSuccess: (result) => this.applyInviteLink(courseId, seq, result.data),
      onError: () => snackbar.error('invite_link.generate_failed')
    });
  }

  /** Disables or re-enables the course's share link. */
  async toggleInviteLink(courseId: string, isRevoked: boolean) {
    const seq = this.beginInviteLinkRequest(courseId);

    await this.execute<ToggleCourseInviteLinkRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites']['link'].$patch({ param: { courseId }, json: { isRevoked } }),
      logContext: 'updating course invite link',
      onSuccess: (result) => {
        this.applyInviteLink(courseId, seq, result.data);
        snackbar.success(isRevoked ? 'invite_link.snackbar.disabled' : 'invite_link.snackbar.enabled');
      },
      onError: () => snackbar.error('invite_link.toggle_failed')
    });
  }

  /**
   * Updates a course member
   * @param courseId Course ID
   * @param memberId Member ID
   * @param data Partial member data to update
   * @returns The updated member data or null on error
   */
  async update(courseId: string, memberId: string, data: Partial<{ roleId: number; email: string }>) {
    await this.execute<UpdatePeopleRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'][':memberId'].$put({
          param: { courseId, memberId },
          json: data
        }),
      logContext: 'updating course member',
      onSuccess: (response) => {
        if (response.data) {
          snackbar.success('Member updated successfully');
          this.success = true;
          this.errors = {};
        }
      },
      onError: (result) => {
        if (result.field) {
          this.errors[result.field] = result.message;
          snackbar.error(result.message);
        } else {
          this.errors.general = result.message;
          snackbar.error(result.message);
        }
      }
    });
  }

  /**
   * Deletes a course member
   * @param courseId Course ID
   * @param memberId Member ID
   * @returns The deleted member data or null on error
   */
  async delete(courseId: string, memberId: string) {
    await this.execute<DeletePeopleRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'][':memberId'].$delete({
          param: { courseId, memberId }
        }),
      logContext: 'deleting course member',
      onSuccess: (response) => {
        if (response.data) {
          snackbar.success('Member removed successfully');
          this.success = true;
          this.errors = {};
        }
      },
      onError: () => {
        snackbar.error('Failed to delete course member');
      }
    });
  }

  /**
   * Gets user course analytics for a specific course
   * @param courseId Course ID
   * @param userId User ID (profile ID)
   * @returns User course analytics data or null on error
   */
  async getUserCourseAnalytics(courseId: string, userId: string) {
    return this.execute<GetUserCourseAnalyticsRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'][':userId']['analytics'].$get({
          param: { courseId, userId }
        }),
      logContext: 'fetching user course analytics',
      onSuccess: (response) => {
        if (response.data) {
          this.success = true;
          this.errors = {};
        }
      },
      onError: () => {
        snackbar.error('Failed to fetch user course analytics');
      }
    });
  }

  /**
   * Resets all learner progress for a course member while keeping them enrolled.
   */
  async resetCourseProgress(courseId: string, memberId: string) {
    await this.execute<ResetMemberCourseProgressRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'][':memberId']['reset-progress'].$post({
          param: { courseId, memberId }
        }),
      logContext: 'resetting course member progress',
      onSuccess: () => {
        snackbar.success('snackbar.course.people.progress_reset');
        this.success = true;
        this.errors = {};
      },
      onError: () => {
        snackbar.error('snackbar.course.people.progress_reset_failed');
      }
    });
  }
}

export const peopleApi = /* @__PURE__ */ new PeopleApi();

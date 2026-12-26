import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import type {
  Cohort,
  CohortDetail,
  CohortInviteLink,
  CohortMember,
  CohortCourse,
  CohortNewsfeed,
  CreateCohortInviteLinkRequest,
  GetCohortInviteLinkRequest,
  ListCohortPeopleQuery,
  ListCohortPeopleRequest,
  ResendCohortInviteRequest,
  RevokeCohortInviteRequest,
  ToggleCohortInviteLinkRequest
} from '../utils/types';
import type {
  TCreateCohort,
  TUpdateCohort,
  TAddCohortMembers,
  TUpdateCohortMember,
  TAddCourseToCohort,
  TInviteStudentsToCohort,
  TAssignExistingStudentsToCohort
} from '@cio/utils/validation/cohort';
import { currentOrg } from '$lib/utils/store/org';
import { showLimitReachedPromptForError } from '$features/ui/utils/limit-reached-utils';
import { hasAcceptedImportRow } from '$features/course/components/people/invite-utils';
import { orgNavCountsApi } from '$features/ui/sidebar/org-sidebar/org-nav-counts.svelte';
import { get } from 'svelte/store';
import { untrack } from 'svelte';
import { isStudentExperience } from '$lib/utils/store/app';
import { snackbar } from '$features/ui/snackbar/store';
import type { ListScope } from '$lib/utils/functions/list-scope';

export const ENROLLED_COHORTS_SCOPE_QUERY = 'enrolled';
import { t } from '$lib/utils/functions/translations';
import { ErrorCodes } from '@cio/utils/constants';

class CohortApi extends BaseApiWithErrors {
  cohorts = $state<Cohort[]>([]);
  cohortsScope = $state<ListScope | null>(null);
  cohort = $state<CohortDetail | null>(null);
  members = $state<CohortMember[]>([]);
  courses = $state<CohortCourse[]>([]);
  newsfeed = $state<CohortNewsfeed | null>(null);
  inviteLink = $state<CohortInviteLink>(null);
  isCohortShellLoading = $state(false);
  currentCohortId = $state<string | null>(null);
  accessDeniedCohortId = $state<string | null>(null);
  /** Which cohort `inviteLink` belongs to, so stale responses can be discarded. */
  activeInviteLinkCohortId = $state<string | null>(null);
  private inviteLinkRequestSeq = 0;

  loadedCohortId = $state<string | null>(null);
  loadedMembersCohortId = $state<string | null>(null);
  loadedCoursesCohortId = $state<string | null>(null);
  loadedCoursesStudentExperience = $state<boolean | null>(null);
  loadedNewsfeedCohortId = $state<string | null>(null);

  syncCohortCourseCount(cohortId: string, courseCount: number) {
    this.cohorts = this.cohorts.map((item) => (item.id === cohortId ? { ...item, courseCount } : item));
  }

  /** Seeds the cohort list from a page `load`, recording which org it belongs to. */
  setCohorts(cohorts: Cohort[], orgId: string) {
    this.cohorts = cohorts;
    this.cohortsScope = { orgId, query: '' };
  }

  async listCohorts() {
    const org = get(currentOrg);
    if (!org.id) return;

    await this.execute<typeof classroomio.cohort.$get>({
      requestFn: () => classroomio.cohort.$get({ query: { organizationId: org.id } }),
      onSuccess: (data) => {
        this.setCohorts(data.data, org.id);
      },
      logContext: 'listCohorts'
    });
  }

  async getCohort(cohortId: string, force = false) {
    if (!force && this.loadedCohortId === cohortId) return;
    // untrack: the layout $effect would otherwise re-run on the 403 and loop.
    if (untrack(() => this.accessDeniedCohortId) === cohortId) this.accessDeniedCohortId = null;

    await this.execute<(typeof classroomio.cohort)[':cohortId']['$get']>({
      requestFn: () => classroomio.cohort[':cohortId'].$get({ param: { cohortId } }),
      onSuccess: (data) => {
        this.cohort = data.data;
        this.loadedCohortId = cohortId;
      },
      onError: (error) => {
        if (this.currentCohortId !== cohortId) return;
        if (error && typeof error === 'object' && 'code' in error && error.code === ErrorCodes.COHORT_FORBIDDEN) {
          this.accessDeniedCohortId = cohortId;
        }
      },
      logContext: 'getCohort'
    });
  }

  resetCohortShell(cohortId?: string) {
    this.currentCohortId = cohortId ?? null;
    this.accessDeniedCohortId = null;
    this.cohort = null;
    this.members = [];
    this.courses = [];
    this.newsfeed = null;
    this.inviteLink = null;
    this.activeInviteLinkCohortId = null;
    this.loadedCohortId = null;
    this.loadedMembersCohortId = null;
    this.loadedCoursesCohortId = null;
    this.loadedCoursesStudentExperience = null;
    this.loadedNewsfeedCohortId = null;
  }

  async ensureCohortShell(cohortId: string, force = false) {
    const studentExperience = get(isStudentExperience);
    const isShellReady =
      this.loadedCohortId === cohortId &&
      this.loadedMembersCohortId === cohortId &&
      this.loadedCoursesCohortId === cohortId &&
      this.loadedCoursesStudentExperience === studentExperience;

    if (!force && isShellReady) {
      return;
    }

    const isCohortChanged = this.currentCohortId !== cohortId;
    if (force || isCohortChanged) {
      this.resetCohortShell(cohortId);
    }

    this.currentCohortId = cohortId;
    this.isCohortShellLoading = true;

    try {
      await Promise.all([
        this.getCohort(cohortId, force),
        this.listMembers(cohortId, force),
        this.listCourses(cohortId, force)
      ]);
    } finally {
      this.isCohortShellLoading = false;
    }
  }

  async createCohort(data: TCreateCohort) {
    const org = get(currentOrg);
    if (!org.id) return;

    await this.execute<typeof classroomio.cohort.$post>({
      requestFn: () =>
        classroomio.cohort.$post({
          json: { ...data, organizationId: org.id }
        }),
      onSuccess: (res) => {
        this.cohorts = [res.data, ...this.cohorts];
        orgNavCountsApi.adjustCount('cohorts', 1);
        snackbar.success(t.get('cohorts.create_success'));
      },
      logContext: 'createCohort'
    });
  }

  async updateCohort(cohortId: string, data: TUpdateCohort) {
    await this.execute<(typeof classroomio.cohort)[':cohortId']['$put']>({
      requestFn: () => classroomio.cohort[':cohortId'].$put({ param: { cohortId }, json: data }),
      onSuccess: (res) => {
        this.cohort = res.data;
        this.cohorts = this.cohorts.map((p) => (p.id === cohortId ? { ...p, ...res.data } : p));
        snackbar.success(t.get('cohorts.update_success'));
      },
      onError: (result) => {
        snackbar.error(result.message || 'Failed to update cohort');
      },
      logContext: 'updateCohort'
    });
  }

  async deleteCohort(cohortId: string) {
    await this.execute<(typeof classroomio.cohort)[':cohortId']['$delete']>({
      requestFn: () => classroomio.cohort[':cohortId'].$delete({ param: { cohortId } }),
      onSuccess: () => {
        this.cohorts = this.cohorts.filter((p) => p.id !== cohortId);
        orgNavCountsApi.adjustCount('cohorts', -1);
        snackbar.success(t.get('cohorts.delete_success'));
      },
      logContext: 'deleteCohort'
    });
  }

  // Members

  async listMembers(cohortId: string, force = false) {
    if (!force && this.loadedMembersCohortId === cohortId) return;

    await this.execute<(typeof classroomio.cohort)[':cohortId']['members']['$get']>({
      requestFn: () => classroomio.cohort[':cohortId'].members.$get({ param: { cohortId } }),
      onSuccess: (data) => {
        this.members = data.data;
        this.loadedMembersCohortId = cohortId;
      },
      logContext: 'listCohortMembers'
    });
  }

  /** Paginated, filtered roster for the people table; `members` stays unpaginated for role lookups. */
  async listPeople(cohortId: string, query: ListCohortPeopleQuery) {
    return this.execute<ListCohortPeopleRequest>({
      requestFn: () =>
        classroomio.cohort[':cohortId'].people.$get({
          param: { cohortId },
          query: {
            page: String(query.page),
            limit: String(query.limit),
            search: query.search,
            roleId: query.roleId === undefined ? undefined : String(query.roleId),
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
            membership: query.membership,
            lastLoginBefore: query.lastLoginBefore
          } as ListCohortPeopleRequest['query']
        }),
      logContext: 'listCohortPeople'
    });
  }

  async addMembers(cohortId: string, data: TAddCohortMembers) {
    await this.execute<(typeof classroomio.cohort)[':cohortId']['members']['$post']>({
      requestFn: () => classroomio.cohort[':cohortId'].members.$post({ param: { cohortId }, json: data }),
      onSuccess: async () => {
        await this.listMembers(cohortId, true);
        snackbar.success(t.get('cohorts.members_added') || 'Members added');
      },
      logContext: 'addCohortMembers'
    });
  }

  async updateMember(cohortId: string, memberId: string, data: TUpdateCohortMember) {
    await this.execute<(typeof classroomio.cohort)[':cohortId']['members'][':memberId']['$put']>({
      requestFn: () =>
        classroomio.cohort[':cohortId'].members[':memberId'].$put({
          param: { cohortId, memberId },
          json: data
        }),
      onSuccess: (res) => {
        this.members = this.members.map((m) => (m.id === memberId ? { ...m, ...res.data } : m));
      },
      logContext: 'updateCohortMember'
    });
  }

  async removeMember(cohortId: string, memberId: string) {
    await this.execute<(typeof classroomio.cohort)[':cohortId']['members'][':memberId']['$delete']>({
      requestFn: () =>
        classroomio.cohort[':cohortId'].members[':memberId'].$delete({
          param: { cohortId, memberId }
        }),
      onSuccess: () => {
        this.members = this.members.filter((m) => m.id !== memberId);
        snackbar.success(t.get('cohorts.member_removed') || 'Member removed');
      },
      logContext: 'removeCohortMember'
    });
  }

  /** Sends a pending student a fresh link to their organization invite with this cohort on it. */
  async resendInvite(cohortId: string, email: string) {
    return this.execute<ResendCohortInviteRequest>({
      requestFn: () => classroomio.cohort[':cohortId'].invite.resend.$post({ param: { cohortId }, json: { email } }),
      onSuccess: () => snackbar.success('audience.invite.resend_snackbar_success'),
      onError: (error) => snackbar.error(error.message || 'snackbar.something'),
      logContext: 'resendCohortInvite'
    });
  }

  /** Removes this cohort from a pending student's organization invite. */
  async revokeInvite(cohortId: string, email: string) {
    return this.execute<RevokeCohortInviteRequest>({
      requestFn: () => classroomio.cohort[':cohortId'].invite.revoke.$post({ param: { cohortId }, json: { email } }),
      onSuccess: () => snackbar.success('cohorts.people.invite_revoked'),
      onError: (error) => snackbar.error(error.message || 'snackbar.something'),
      logContext: 'revokeCohortInvite'
    });
  }

  // Courses

  async listCourses(cohortId: string, force = false) {
    const studentExperience = get(isStudentExperience);

    if (
      !force &&
      this.loadedCoursesCohortId === cohortId &&
      this.loadedCoursesStudentExperience === studentExperience
    ) {
      return;
    }

    await this.execute<(typeof classroomio.cohort)[':cohortId']['courses']['$get']>({
      requestFn: () => classroomio.cohort[':cohortId'].courses.$get({ param: { cohortId } }),
      onSuccess: (data) => {
        this.courses = data.data;
        this.syncCohortCourseCount(cohortId, data.data.length);
        this.loadedCoursesCohortId = cohortId;
        this.loadedCoursesStudentExperience = studentExperience;
      },
      logContext: 'listCohortCourses'
    });
  }

  async addCourse(cohortId: string, data: TAddCourseToCohort) {
    await this.execute<(typeof classroomio.cohort)[':cohortId']['courses']['$post']>({
      requestFn: () => classroomio.cohort[':cohortId'].courses.$post({ param: { cohortId }, json: data }),
      onSuccess: async () => {
        await this.listCourses(cohortId, true);
        this.syncCohortCourseCount(cohortId, this.courses.length);
        snackbar.success(t.get('cohorts.course_added') || 'Course added');
      },
      logContext: 'addCourseToCohort'
    });
  }

  async addCourses(cohortId: string, courseIds: string[]) {
    if (courseIds.length === 0) {
      return false;
    }

    this.isLoading = true;
    this.error = null;
    this.success = false;

    try {
      for (const courseId of courseIds) {
        const response = await classroomio.cohort[':cohortId'].courses.$post({
          param: { cohortId },
          json: { courseId }
        });
        const result = (await response.json()) as { success?: boolean; error?: string };

        if (!result.success) {
          this.error = result.error ?? 'Failed to add course to cohort';
          return false;
        }
      }

      await this.listCourses(cohortId, true);
      this.syncCohortCourseCount(cohortId, this.courses.length);

      const successMessage =
        courseIds.length === 1
          ? t.get('cohorts.course_added') || 'Course added'
          : t.get('cohorts.multiple_added') || 'Courses added';

      snackbar.success(successMessage);
      this.success = true;
      return true;
    } catch (error) {
      console.error('Error in addCoursesToCohort:', error);
      this.error = error instanceof Error ? error.message : 'Failed to add courses to cohort';
      return false;
    } finally {
      this.isLoading = false;
    }
  }

  async removeCourse(cohortId: string, courseId: string) {
    await this.execute<(typeof classroomio.cohort)[':cohortId']['courses'][':courseId']['$delete']>({
      requestFn: () =>
        classroomio.cohort[':cohortId'].courses[':courseId'].$delete({
          param: { cohortId, courseId }
        }),
      onSuccess: () => {
        this.courses = this.courses.filter((c) => c.courseId !== courseId);
        this.syncCohortCourseCount(cohortId, this.courses.length);
        snackbar.success(t.get('cohorts.course_removed') || 'Course removed');
      },
      logContext: 'removeCourseFromCohort'
    });
  }

  // Invitations (cohort-scoped)

  /**
   * Invite new students to a cohort by CSV. Goes through the cohort-scoped
   * endpoint so a Cohort ADMIN/TUTOR can invite without org-admin rights.
   * Returns whether the call succeeded so callers can refresh their lists.
   */
  async inviteStudentsToCohort(cohortId: string, data: TInviteStudentsToCohort) {
    const result = await this.execute<(typeof classroomio.cohort)[':cohortId']['invite']['$post']>({
      requestFn: () => classroomio.cohort[':cohortId'].invite.$post({ param: { cohortId }, json: data }),
      onSuccess: async (response) => {
        await this.listMembers(cohortId, true);

        if (hasAcceptedImportRow(response.data.rows)) {
          snackbar.success(t.get('cohorts.invite_sent') || 'Invites sent');
        }
      },
      onError: (error) => {
        if (showLimitReachedPromptForError(error)) return;

        snackbar.error(error.message || 'snackbar.something');
      },
      logContext: 'inviteStudentsToCohort'
    });

    return result?.data ?? null;
  }

  /**
   * Assign existing org audience student profiles to this cohort.
   * Same scoping as `inviteStudentsToCohort` — caller only needs cohort-team
   * membership for this cohort.
   */
  async assignExistingStudentsToCohort(cohortId: string, data: TAssignExistingStudentsToCohort): Promise<boolean> {
    let ok = false;

    await this.execute<(typeof classroomio.cohort)[':cohortId']['invite']['assign']['$post']>({
      requestFn: () => classroomio.cohort[':cohortId'].invite.assign.$post({ param: { cohortId }, json: data }),
      onSuccess: async () => {
        await this.listMembers(cohortId, true);
        snackbar.success(t.get('cohorts.members_added') || 'Members added');
        ok = true;
      },
      logContext: 'assignExistingStudentsToCohort'
    });

    return ok;
  }

  // Invite link

  /** Discards responses for a cohort that is no longer active, or a superseded request. */
  private applyInviteLink(cohortId: string, seq: number, invite: CohortInviteLink) {
    if (this.activeInviteLinkCohortId !== cohortId) return;
    if (seq !== this.inviteLinkRequestSeq) return;

    this.inviteLink = invite;
  }

  /** Points the state at a cohort, clearing any link held for a previous one. */
  private beginInviteLinkRequest(cohortId: string): number {
    if (this.activeInviteLinkCohortId !== cohortId) {
      this.activeInviteLinkCohortId = cohortId;
      this.inviteLink = null;
    }

    this.inviteLinkRequestSeq += 1;

    return this.inviteLinkRequestSeq;
  }

  /** Loads the cohort's share link without creating one. */
  async getInviteLink(cohortId: string) {
    const seq = this.beginInviteLinkRequest(cohortId);

    await this.execute<GetCohortInviteLinkRequest>({
      requestFn: () => classroomio.cohort[':cohortId']['invite-link'].$get({ param: { cohortId } }),
      onSuccess: (result) => this.applyInviteLink(cohortId, seq, result.data),
      onError: () => snackbar.error('invite_link.load_failed'),
      logContext: 'getCohortInviteLink'
    });
  }

  /** Returns the cohort's share link, creating it on first call. */
  async generateInviteLink(cohortId: string) {
    const seq = this.beginInviteLinkRequest(cohortId);

    await this.execute<CreateCohortInviteLinkRequest>({
      requestFn: () => classroomio.cohort[':cohortId']['invite-link'].$post({ param: { cohortId } }),
      onSuccess: (result) => this.applyInviteLink(cohortId, seq, result.data),
      onError: () => snackbar.error('invite_link.generate_failed'),
      logContext: 'generateCohortInviteLink'
    });
  }

  /** Disables or re-enables the cohort's share link. */
  async toggleInviteLink(cohortId: string, isRevoked: boolean) {
    const seq = this.beginInviteLinkRequest(cohortId);

    await this.execute<ToggleCohortInviteLinkRequest>({
      requestFn: () =>
        classroomio.cohort[':cohortId']['invite-link'].$patch({ param: { cohortId }, json: { isRevoked } }),
      onSuccess: (result) => {
        this.applyInviteLink(cohortId, seq, result.data);
        snackbar.success(isRevoked ? 'invite_link.snackbar.disabled' : 'invite_link.snackbar.enabled');
      },
      onError: () => snackbar.error('invite_link.toggle_failed'),
      logContext: 'toggleCohortInviteLink'
    });
  }

  // Newsfeed

  async listNewsfeed(cohortId: string, force = false, cursor?: string) {
    if (!force && this.loadedNewsfeedCohortId === cohortId) return;

    await this.execute<(typeof classroomio.cohort)[':cohortId']['newsfeed']['$get']>({
      requestFn: () =>
        classroomio.cohort[':cohortId'].newsfeed.$get({
          param: { cohortId },
          query: { limit: '10', ...(cursor ? { cursor } : {}) }
        }),
      onSuccess: (data) => {
        this.newsfeed = data.data;
        this.loadedNewsfeedCohortId = cohortId;
      },
      logContext: 'listCohortNewsfeed'
    });
  }

  // LMS — enrolled cohorts

  async listEnrolledCohorts() {
    const orgId = get(currentOrg).id;

    await this.execute<typeof classroomio.cohort.enrolled.$get>({
      requestFn: () => classroomio.cohort.enrolled.$get({}),
      onSuccess: (data) => {
        this.cohorts = data.data;
        this.cohortsScope = { orgId, query: ENROLLED_COHORTS_SCOPE_QUERY };
      },
      logContext: 'listEnrolledCohorts'
    });
  }
}

export const cohortApi = new CohortApi();

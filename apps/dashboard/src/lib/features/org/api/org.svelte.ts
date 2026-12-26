import type {
  AssignAudienceCoursesRequest,
  CreateLinkInviteRequest,
  BulkAudienceActionRequest,
  BulkAudienceActionStatusRequest,
  AudienceExportRequest,
  BulkAudiencePreviewRequest,
  DeleteAudienceMemberRequest,
  DeleteTeamRequest,
  DomainRequestRequest,
  GetAudienceRequest,
  GetLinkInviteRequest,
  GetOrgPublicCoursesRequest,
  GetOrgPublicLearningPathsRequest,
  GetStudentEmailTemplatesRequest,
  ImportAudienceRequest,
  InviteTeamRequest,
  JoinAcademyRequest,
  OrgLinkInvite,
  OrgPublicCourses,
  OrgPublicLearningPaths,
  OrganizationAudience,
  OrganizationAudiencePagination,
  OrganizationAudienceQuery,
  OrganizationTeamMembers,
  ResendAudienceInviteRequest,
  ResetStudentEmailTemplateRequest,
  ReorderOrgCoursesRequest,
  ReorderOrgLearningPathsRequest,
  RevokeAudienceInviteRequest,
  SaveStudentEmailTemplateRequest,
  SendStudentEmailTemplateTestRequest,
  StudentEmailTemplateTestDraft,
  ToggleLinkInviteRequest,
  UndoBulkAudienceActionRequest,
  UpdateOrganizationRequest,
  UpdateTeamMemberRoleRequest,
  TOrgUpdateForm
} from '../utils/types';
import type { EmailLocale, StudentEmailId } from '@cio/utils/email';
import {
  BaseApiWithErrors,
  classroomio,
  hasErrorCode,
  matchesError,
  type NormalizedApiError
} from '$lib/utils/services/api';
import type {
  TAssignAudienceCourses,
  TAudienceInviteByEmail,
  TCreateOrganization,
  TCourseReorder,
  TBulkAudienceAction,
  TImportAudienceMembersInput,
  TUpdateOrganization,
  TUpdateTeamMemberRole
} from '@cio/utils/validation/organization';
import type { TLearningPathReorder } from '@cio/utils/validation/learning-path';
import { ZBulkAudienceAction, ZCreateOrganization, ZUpdateOrganization } from '@cio/utils/validation/organization';
import { adjustOrgLimitUsage, currentOrg, mergeAccountOrgFromServer, orgs } from '$lib/utils/store/org';
import { showLimitReachedPromptForError } from '$features/ui/utils/limit-reached-utils';

import type { AccountOrg } from '$features/app/types';
import type { GetTeamRequest } from '../utils/types';
import { ROLE, ErrorCodes } from '@cio/utils/constants';
import { ROLE_LABEL } from '$lib/utils/constants/roles';
import { get } from 'svelte/store';
import { isListFor, type ListScope } from '$lib/utils/functions/list-scope';
import { shareInFlight } from '$lib/utils/functions/share-in-flight';
import { goto } from '$app/navigation';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { resolve } from '$app/paths';
import { snackbar } from '$features/ui/snackbar/store';
import { orgNavCountsApi } from '$features/ui/sidebar/org-sidebar/org-nav-counts.svelte';
import { t } from '$lib/utils/functions/translations';
import { uploadImage } from '$lib/utils/services/upload';
import { authClient } from '$lib/utils/services/auth/client';
import {
  DEFAULT_ORG_AUDIENCE_QUERY,
  toAudienceBulkFilterQuery,
  toAudienceRequestQuery
} from '../utils/audience-query-utils';
import { resolveOrgJoinRedirect } from '../utils/org-join-redirect';
import type { ZodError } from 'zod';

const PUBLISHED_COURSES_ORDERING_LIMIT = 100;

/**
 * API class for organization operations
 */
class OrgApi extends BaseApiWithErrors {
  private teamScope: ListScope | null = null;
  teamMembers = $state<OrganizationTeamMembers>([]);
  audience = $state<OrganizationAudience>([]);
  audiencePagination = $state<OrganizationAudiencePagination | null>(null);
  publicCourses: OrgPublicCourses = $state([]);
  hasMorePublicCourses = $state(false);
  publicCoursesLoadedSiteName: string | null = $state(null);
  publicLearningPaths: OrgPublicLearningPaths = $state([]);
  hasMorePublicLearningPaths = $state(false);
  publicLearningPathsLoadedSiteName: string | null = $state(null);
  joinErrorCode = $state<string | null>(null);

  isFetchingOrgPublicCourses = $state(false);
  isFetchingOrgPublicLearningPaths = $state(false);
  private activePublicCoursesFetch: Promise<void> | null = null;
  private activePublicCoursesFetchSiteName: string | null = null;
  private activePublicLearningPathsFetch: Promise<void> | null = null;
  private activePublicLearningPathsFetchSiteName: string | null = null;
  private publicCoursesRequestSeq = 0;
  private publicLearningPathsRequestSeq = 0;
  private activeAudienceRequestController: AbortController | null = null;

  async joinAcademy(orgId: string, redirectTo = '/lms') {
    this.joinErrorCode = null;

    return this.execute<JoinAcademyRequest>({
      requestFn: () => classroomio.organization.join.$post({}, { headers: { 'cio-org-id': orgId } }),
      logContext: 'joining academy',
      onSuccess: async (response) => {
        if (response.data.pendingInvite) {
          window.location.href = '/';
          return;
        }

        await authClient.getSession({ query: { disableCookieCache: true } });
        window.location.href = resolveOrgJoinRedirect(redirectTo, window.location.origin);
      },
      onError: (result) => {
        if (result.code) {
          this.joinErrorCode = result.code;
        }

        snackbar.error('invite.organization.messages.join_failed');
      }
    });
  }

  cancelAudienceRequest() {
    this.activeAudienceRequestController?.abort();
    this.activeAudienceRequestController = null;
  }

  /**
   * Gets organization team members (non-students)
   * @returns Team members array
   */
  async getOrgTeam() {
    const orgId = get(currentOrg).id;

    return this.execute<GetTeamRequest>({
      requestFn: () => classroomio.organization.team.$get(),
      logContext: 'fetching organization team',
      onSuccess: (response) => {
        // Map API response to include role and isAdmin directly in the API layer
        const mappedTeam = response.data.map((member) => ({
          ...member,
          role: ROLE_LABEL[member.roleId] || '',
          isAdmin: member.roleId === ROLE.ADMIN,
          verified: member.verified ?? false
        }));

        // Update both API state and store
        this.teamMembers = mappedTeam;
        this.teamScope = { orgId, query: '' };
      }
    });
  }

  /** Loads the team once per organization, for readers such as mention pickers; concurrent callers share one request. */
  async ensureOrgTeam() {
    const orgId = get(currentOrg).id;
    if (!orgId || isListFor(this.teamScope, { orgId, query: '' })) return;

    await shareInFlight(`org-team:${orgId}`, () => this.getOrgTeam());
  }

  /**
   * Gets organization audience (students)
   * @param orgId Organization ID
   * @returns Audience array
   */
  async getOrgAudience(
    orgId?: string,
    query?: Partial<OrganizationAudienceQuery>,
    options: { abortPrevious?: boolean; signal?: AbortSignal } = {}
  ) {
    if (!orgId) return;

    const requestQuery = toAudienceRequestQuery({
      ...DEFAULT_ORG_AUDIENCE_QUERY,
      ...query
    });

    let requestSignal = options.signal;
    let requestController: AbortController | null = null;

    if (options.abortPrevious) {
      this.cancelAudienceRequest();
      requestController = new AbortController();
      this.activeAudienceRequestController = requestController;
      requestSignal = requestController.signal;
    }

    const response = await this.execute<GetAudienceRequest>({
      requestFn: () =>
        classroomio.organization.audience.$get(
          {
            query: requestQuery!
          },
          {
            init: {
              signal: requestSignal
            }
          }
        ),
      logContext: 'fetching organization audience',
      onSuccess: (response) => {
        this.audience = response.data;
        this.audiencePagination = response.pagination;
      }
    });

    if (requestController && this.activeAudienceRequestController === requestController) {
      this.activeAudienceRequestController = null;
    }

    return response;
  }

  /**
   * Clears the cached public-courses site so the next `load*IfNeeded` refetches.
   */
  invalidatePublicCourses() {
    this.publicCoursesLoadedSiteName = null;
  }

  /**
   * Clears the cached public-paths site so the next `load*IfNeeded` refetches.
   * Failures also clear via `clearOnFailure` but stay retryable (loaded stays null).
   */
  invalidatePublicLearningPaths() {
    this.publicLearningPathsLoadedSiteName = null;
  }

  /**
   * Shared dedupe + loading-flag wrapper for the public catalog fetches.
   * Only the newest request for a resource writes state; stale responses are
   * discarded. A failure clears the list but does not count as loaded, so the
   * next `load*IfNeeded` call retries.
   */
  private runDedupedPublicCatalogFetch(
    siteName: string,
    control: {
      getActiveFetch: () => Promise<void> | null;
      getActiveSiteName: () => string | null;
      setActive: (promise: Promise<void> | null, fetchSiteName: string | null) => void;
      setFetching: (value: boolean) => void;
      getLoadedSiteName: () => string | null;
      clearOnFailure: () => void;
      nextRequestSeq: () => number;
      getRequestSeq: () => number;
    },
    run: (isCurrent: () => boolean) => Promise<void>
  ): Promise<void> {
    if (control.getActiveFetch() && control.getActiveSiteName() === siteName) {
      return control.getActiveFetch()!;
    }

    const requestSeq = control.nextRequestSeq();
    const isCurrent = () => control.getRequestSeq() === requestSeq;
    control.setFetching(true);

    const fetchPromise = run(isCurrent).finally(() => {
      if (!isCurrent()) return; // a newer request owns the state

      control.setFetching(false);
      control.setActive(null, null);

      if (control.getLoadedSiteName() !== siteName) {
        control.clearOnFailure(); // failed: clear, but stay retryable
      }
    });

    control.setActive(fetchPromise, siteName);

    return fetchPromise;
  }

  /**
   * Refetches public courses for a site, clearing any cached settings preview data.
   */
  async refreshPublicCourses(siteName: string) {
    if (!siteName) {
      return;
    }

    this.invalidatePublicCourses();
    await this.fetchPublicCoursesBySiteName(siteName);
  }

  /**
   * Refetches public learning paths for a site, clearing cached preview data.
   */
  async refreshPublicLearningPaths(siteName: string) {
    if (!siteName) {
      return;
    }

    this.invalidatePublicLearningPaths();
    await this.fetchPublicLearningPathsBySiteName(siteName);
  }

  /**
   * Loads public courses for a site when they have not been fetched yet.
   * Skips the request when courses are already in memory for the same site.
   */
  async loadPublicCoursesIfNeeded(siteName: string) {
    if (!siteName || this.publicCoursesLoadedSiteName === siteName) {
      return;
    }

    await this.fetchPublicCoursesBySiteName(siteName);
  }

  /**
   * Loads public learning paths for a site when they have not been fetched yet.
   * Skips the request when paths are already in memory for the same site.
   */
  async loadPublicLearningPathsIfNeeded(siteName: string) {
    if (!siteName || this.publicLearningPathsLoadedSiteName === siteName) {
      return;
    }

    await this.fetchPublicLearningPathsBySiteName(siteName);
  }

  /**
   * Gets public courses by organization siteName (for landing pages)
   * @param siteName Organization site name
   */
  async getPublicCoursesBySiteName(siteName: string) {
    this.invalidatePublicCourses();
    await this.fetchPublicCoursesBySiteName(siteName);
  }

  /**
   * Gets public learning paths by organization siteName (for landing pages)
   * @param siteName Organization site name
   */
  async getPublicLearningPathsBySiteName(siteName: string) {
    this.invalidatePublicLearningPaths();
    await this.fetchPublicLearningPathsBySiteName(siteName);
  }

  /**
   * Gets public courses by organization siteName (for landing pages).
   * Only the newest request writes state; stale responses are discarded.
   * @param siteName Organization site name
   */
  private fetchPublicCoursesBySiteName(siteName: string): Promise<void> {
    return this.runDedupedPublicCatalogFetch(
      siteName,
      {
        getActiveFetch: () => this.activePublicCoursesFetch,
        getActiveSiteName: () => this.activePublicCoursesFetchSiteName,
        setActive: (promise, fetchSiteName) => {
          this.activePublicCoursesFetch = promise;
          this.activePublicCoursesFetchSiteName = fetchSiteName;
        },
        setFetching: (value) => {
          this.isFetchingOrgPublicCourses = value;
        },
        getLoadedSiteName: () => this.publicCoursesLoadedSiteName,
        clearOnFailure: () => {
          this.publicCourses = [];
          this.hasMorePublicCourses = false;
        },
        nextRequestSeq: () => ++this.publicCoursesRequestSeq,
        getRequestSeq: () => this.publicCoursesRequestSeq
      },
      (isCurrent) =>
        this.execute<GetOrgPublicCoursesRequest>({
          requestFn: () =>
            classroomio.organization.courses.public.$get({
              query: { siteName }
            }),
          logContext: 'fetching public courses',
          onSuccess: (response) => {
            if (!isCurrent()) return;
            this.publicCourses = response.data.courses;
            this.hasMorePublicCourses = response.data.hasMoreCourses;
            this.publicCoursesLoadedSiteName = siteName;
          }
        }).then(() => undefined)
    );
  }

  /**
   * Gets public learning paths by organization siteName (for landing pages).
   * Only the newest request writes state; stale responses are discarded.
   */
  private fetchPublicLearningPathsBySiteName(siteName: string): Promise<void> {
    return this.runDedupedPublicCatalogFetch(
      siteName,
      {
        getActiveFetch: () => this.activePublicLearningPathsFetch,
        getActiveSiteName: () => this.activePublicLearningPathsFetchSiteName,
        setActive: (promise, fetchSiteName) => {
          this.activePublicLearningPathsFetch = promise;
          this.activePublicLearningPathsFetchSiteName = fetchSiteName;
        },
        setFetching: (value) => {
          this.isFetchingOrgPublicLearningPaths = value;
        },
        getLoadedSiteName: () => this.publicLearningPathsLoadedSiteName,
        clearOnFailure: () => {
          this.publicLearningPaths = [];
          this.hasMorePublicLearningPaths = false;
        },
        nextRequestSeq: () => ++this.publicLearningPathsRequestSeq,
        getRequestSeq: () => this.publicLearningPathsRequestSeq
      },
      (isCurrent) =>
        this.execute<GetOrgPublicLearningPathsRequest>({
          requestFn: () =>
            classroomio.organization['learning-paths'].public.$get({
              query: { siteName }
            }),
          logContext: 'fetching public learning paths',
          onSuccess: (response) => {
            if (!isCurrent()) return;
            this.publicLearningPaths = response.data.learningPaths;
            this.hasMorePublicLearningPaths = response.data.hasMoreLearningPaths;
            this.publicLearningPathsLoadedSiteName = siteName;
          }
        }).then(() => undefined)
    );
  }

  /**
   * Lists published courses for the manual ordering editor (up to 100)
   * Keeps the landing-page preview state (`publicCourses`) untouched.
   * @param siteName Organization site name
   * @returns Published courses array in their current display order
   */
  async listPublishedCoursesForOrdering(siteName: string): Promise<OrgPublicCourses> {
    if (!siteName) {
      return [];
    }

    const response = await this.execute<GetOrgPublicCoursesRequest>({
      requestFn: () =>
        classroomio.organization.courses.public.$get({
          query: { siteName, limit: String(PUBLISHED_COURSES_ORDERING_LIMIT) }
        }),
      logContext: 'fetching published courses for ordering'
    });

    if (!response) {
      throw new Error('Failed to fetch published courses for ordering');
    }

    return response.data.courses;
  }

  /**
   * Persists the manual display order of published courses
   * @param orders Array of course IDs with their new positions
   */
  async reorderPublishedCourses(orders: TCourseReorder['courses'], options: { showToast?: boolean } = {}) {
    const { showToast = false } = options;
    return this.execute<ReorderOrgCoursesRequest>({
      requestFn: () =>
        classroomio.organization.courses.reorder.$post({
          json: {
            courses: orders
          }
        }),
      logContext: 'reordering published courses',
      onSuccess: () => {
        if (showToast) {
          snackbar.success('snackbar.landing_page_settings.success.courses_reordered');
        }
      },
      onError: () => snackbar.error('snackbar.landing_page_settings.error.courses_reorder_failed')
    });
  }

  /**
   * Lists every published learning path for the manual ordering editor, a page at a time
   * Keeps the landing-page preview state (`publicLearningPaths`) untouched.
   * @param siteName Organization site name
   * @returns Published learning paths in their current display order
   */
  async listPublishedLearningPathsForOrdering(siteName: string): Promise<OrgPublicLearningPaths> {
    if (!siteName) {
      return [];
    }

    const paths: OrgPublicLearningPaths = [];
    let page = 1;
    let hasMore = true;

    while (hasMore) {
      const query = { siteName, page: String(page), limit: String(PUBLISHED_COURSES_ORDERING_LIMIT) };
      const response = await this.execute<GetOrgPublicLearningPathsRequest>({
        requestFn: () => classroomio.organization['learning-paths'].public.$get({ query }),
        logContext: 'fetching published learning paths for ordering'
      });

      if (!response) {
        throw new Error('Failed to fetch published learning paths for ordering');
      }

      paths.push(...response.data.learningPaths);
      hasMore = response.data.hasMoreLearningPaths;
      page += 1;
    }

    return paths;
  }

  /**
   * Persists which published learning paths the landing page shows first, in order
   * @param orders Learning path IDs with their new positions; an empty list clears the selection
   */
  async reorderPublishedLearningPaths(orders: TLearningPathReorder['learningPaths']) {
    return this.execute<ReorderOrgLearningPathsRequest>({
      requestFn: () =>
        classroomio.organization['learning-paths'].reorder.$post({
          json: {
            learningPaths: orders
          }
        }),
      logContext: 'reordering published learning paths',
      onError: () => snackbar.error('snackbar.landing_page_settings.error.learning_paths_reorder_failed')
    });
  }

  /**
   * Creates a new organization with the current user as owner
   * @param fields Organization creation data (name, siteName)
   */
  async create(fields: TCreateOrganization) {
    const result = ZCreateOrganization.safeParse(fields);
    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error, 'organization');
      return;
    }

    await this.execute<typeof classroomio.organization.$post>({
      requestFn: () =>
        classroomio.organization.$post({
          json: result.data
        }),
      logContext: 'creating organization',
      onSuccess: (response) => {
        if (!response.data) {
          return;
        }

        const { organization, organizations } = response.data;

        // Update stores
        orgs.set(organizations.map((org) => mergeAccountOrgFromServer(org)));
        const createdOrg = organizations.find((org) => org.id === organization.id);
        if (createdOrg) {
          currentOrg.set(mergeAccountOrgFromServer(createdOrg));
        }

        snackbar.success('snackbar.success_update');

        goto(resolve(`/org/${organization.siteName}`, {}));
      },
      onError: (result) => {
        this.handleValidationError(result);

        if (!result.field) {
          snackbar.error(result.message);
        }
      }
    });
  }

  /**
   * Updates an organization
   * @param orgId Organization ID
   * @param fields Organization update data (name, avatar, theme, landingpage)
   * @param options Options for the update operation
   * @param options.onSuccess Callback function to be called on success
   */
  async update(
    orgId: string,
    fields: TOrgUpdateForm,
    options: { onSuccess?: (data: TUpdateOrganization) => void } = {}
  ) {
    this.success = false;
    const { avatar, favicon, ...rest } = fields;
    const validationPayload = {
      ...rest,
      ...(typeof favicon === 'string' || favicon === null ? { favicon } : {})
    };
    const result = ZUpdateOrganization.safeParse(validationPayload);

    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error, 'organization');
      // Show the first validation error to the user
      const firstError = Object.values(this.errors)[0];
      if (firstError) {
        snackbar.error(firstError);
      }
      return;
    }

    this.isLoading = true;

    // Handle avatar upload if provided
    let avatarUrl: string | undefined;
    if (avatar instanceof File) {
      avatarUrl = await uploadImage(avatar);
    } else if (typeof avatar === 'string') {
      avatarUrl = avatar;
    }

    let resolvedFavicon: string | null | undefined;
    if (favicon instanceof File) {
      resolvedFavicon = await uploadImage(favicon);
    } else if (typeof favicon === 'string') {
      resolvedFavicon = favicon;
    } else if (favicon === null) {
      resolvedFavicon = null;
    }

    // Build update payload
    fields.avatar = undefined;
    fields.favicon = undefined;
    const updates: TUpdateOrganization = {
      ...fields,
      landingpage: fields.landingpage ?? undefined,
      avatarUrl
    };

    if (resolvedFavicon !== undefined) {
      updates.favicon = resolvedFavicon;
    }

    await this.execute<UpdateOrganizationRequest>({
      requestFn: () =>
        classroomio.organization.$put({
          json: updates
        }),
      logContext: 'updating organization',
      onSuccess: (response) => {
        if (!response.data) {
          return;
        }

        orgs.update((_orgs) =>
          _orgs.map((org) => {
            if (org.id === orgId) {
              return mergeAccountOrgFromServer({ ...org, ...response.data } as AccountOrg);
            }

            return org;
          })
        );
        const currentOrgData = get(currentOrg);

        if (currentOrgData.id === orgId) {
          currentOrg.update((org) => mergeAccountOrgFromServer({ ...org, ...response.data } as AccountOrg));
        }

        this.success = true;
        this.errors = {};

        // Custom onSuccess replaces the default toast, not the store sync.
        // Auth settings derive dirty state from `$currentOrg`, so skipping this
        // left Save/Cancel visible after a successful public-signups toggle.
        if (options.onSuccess) {
          options.onSuccess({
            name: response.data.name,
            avatarUrl: response.data.avatarUrl ?? undefined,
            favicon: response.data.favicon ?? undefined,
            theme: response.data.theme ?? undefined,
            landingpage: response.data.landingpage ?? undefined,
            siteName: response.data.siteName ?? undefined,
            customization: response.data.customization ?? undefined
          });
          return;
        }

        snackbar.success('snackbar.course_settings.success.update_successful');
      },
      onError: (error) => {
        console.error('Error updating organization:', error);

        if (matchesError(error, { field: 'siteName' }) || hasErrorCode(error, ErrorCodes.SITENAME_EXISTS)) {
          this.errors = { ...this.errors, siteName: error.message };
          snackbar.error(error.message);
          return;
        }

        if (error.field) {
          this.errors = { ...this.errors, [error.field]: error.message };
          snackbar.error(error.message);
          return;
        }

        this.errors = { ...this.errors, general: error.message };
        snackbar.error(`${t.get('snackbar.update_failed')}: ${error.message}`);
      }
    });
  }

  private showStudentEmailTemplateError(result: NormalizedApiError) {
    snackbar.error(result.message || 'snackbar.something');
  }

  async listStudentEmailTemplates() {
    return this.execute<GetStudentEmailTemplatesRequest>({
      requestFn: () => classroomio.organization['email-templates'].$get(),
      logContext: 'fetching student email templates',
      onError: (result) => this.showStudentEmailTemplateError(result)
    });
  }

  async saveStudentEmailTemplate(
    emailId: StudentEmailId,
    locale: EmailLocale,
    content: string,
    subject?: string | null
  ) {
    return this.execute<SaveStudentEmailTemplateRequest>({
      requestFn: () =>
        classroomio.organization['email-templates'][':emailId'][':locale'].$put({
          param: { emailId, locale },
          json: { content, subject }
        }),
      logContext: 'saving student email template',
      onError: (result) => this.showStudentEmailTemplateError(result)
    });
  }

  async resetStudentEmailTemplate(emailId: StudentEmailId, locale: EmailLocale) {
    return this.execute<ResetStudentEmailTemplateRequest>({
      requestFn: () =>
        classroomio.organization['email-templates'][':emailId'][':locale'].$delete({
          param: { emailId, locale }
        }),
      logContext: 'resetting student email template',
      onError: (result) => this.showStudentEmailTemplateError(result)
    });
  }

  async sendStudentEmailTemplateTest(
    emailId: StudentEmailId,
    locale: EmailLocale,
    draft: StudentEmailTemplateTestDraft
  ) {
    return this.execute<SendStudentEmailTemplateTestRequest>({
      requestFn: () =>
        classroomio.organization['email-templates'][':emailId'][':locale'].test.$post({
          param: { emailId, locale },
          json: draft
        }),
      logContext: 'sending student email test',
      onError: (result) => this.showStudentEmailTemplateError(result)
    });
  }

  /**
   * Invites team members to the organization
   *
   * @param emails Array of email addresses
   * @param roleId Role ID (ADMIN or TUTOR)
   */
  async inviteTeamMembers(emails: string[], roleId: number, confirmedStudentEmails: string[] = []) {
    return this.execute<InviteTeamRequest>({
      requestFn: () =>
        classroomio.organization.team.invite.$post({
          json: { emails, roleId, confirmedStudentEmails }
        }),
      logContext: 'inviting team members',
      onSuccess: (response) => {
        if (response.data.queuedCount > 0) {
          adjustOrgLimitUsage('teamMembers', response.data.queuedCount);
          void this.getOrgTeam();
        }
      },
      onError: (result) => {
        if (showLimitReachedPromptForError(result)) return;

        if (result.field) {
          this.errors[result.field] = result.message;
        } else {
          snackbar.error(result.message);
        }
      }
    });
  }

  /**
   * Changes another team member's organization role.
   *
   * @param memberId Member ID to update
   * @param roleId Admin or tutor role id
   */
  async updateTeamMemberRole(memberId: number, roleId: TUpdateTeamMemberRole['roleId']) {
    return this.execute<UpdateTeamMemberRoleRequest>({
      requestFn: () =>
        classroomio.organization.team[':memberId'].$patch({
          param: { memberId: memberId.toString() },
          json: { roleId }
        }),
      logContext: 'updating team member role',
      onSuccess: async () => {
        snackbar.success('snackbar.team_members.role_updated');
        await this.getOrgTeam();
      },
      onError: (result) => {
        if (hasErrorCode(result, ErrorCodes.ORG_TEAM_LAST_ADMIN)) {
          snackbar.error('snackbar.team_members.last_admin');
          return;
        }

        snackbar.error('snackbar.team_members.role_update_failed');
      }
    });
  }

  /**
   * Removes a team member from the organization
   *
   * @param memberId Member ID to remove
   * @param options.refresh Reload the team after removal; pass false when the caller refreshes once after a batch
   */
  async removeTeamMember(memberId: number, options: { refresh?: boolean } = {}) {
    const { refresh = true } = options;

    return this.execute<DeleteTeamRequest>({
      requestFn: () =>
        classroomio.organization.team[':memberId'].$delete({
          param: { memberId: memberId.toString() }
        }),
      logContext: 'removing team member',
      onSuccess: async () => {
        adjustOrgLimitUsage('teamMembers', -1);
        if (refresh) await this.getOrgTeam();
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  /**
   * Sends a domain request (connect, refresh, or remove)
   * @param action Domain operation action
   * @param domain Domain name
   * @returns Domain request response data
   */
  async sendDomainRequest(action: 'connect' | 'refresh' | 'remove', domain: string) {
    return this.execute<DomainRequestRequest>({
      requestFn: () =>
        classroomio.domain.$post({
          json: {
            action,
            domain
          }
        }),
      logContext: `processing domain request: ${action}`,
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  /**
   * Imports users into the organization as students
   */
  async importAudienceMembers(data: TImportAudienceMembersInput) {
    return this.execute<ImportAudienceRequest>({
      requestFn: () =>
        classroomio.organization.audience.import.$post({
          json: data
        }),
      logContext: 'importing audience members',
      onSuccess: (response) => {
        const d = response.data;
        snackbar.success(
          t.get('audience.import.snackbar_success', {
            imported: d.imported,
            assigned: d.assigned ?? 0,
            pendingInvitesRenewed: d.pendingInvitesRenewed ?? 0,
            emailsSent: d.emailsSent
          })
        );
        this.success = true;
        void orgNavCountsApi.refresh();
      },
      onError: (result) => {
        if (showLimitReachedPromptForError(result)) return;

        if (result.field) {
          this.errors[result.field] = result.message;
        } else {
          snackbar.error(result.message);
        }
      }
    });
  }

  /**
   * Assigns existing audience members to courses
   */
  async assignAudienceToCourses(data: TAssignAudienceCourses) {
    return this.execute<AssignAudienceCoursesRequest>({
      requestFn: () =>
        classroomio.organization.audience['assign-courses'].$post({
          json: data
        }),
      logContext: 'assigning audience to courses',
      onSuccess: (response) => {
        const d = response.data;
        const skippedNames = d.skippedPathOnlyCourseNames ?? [];
        if (skippedNames.length > 0) {
          snackbar.info(
            t.get('audience.assign.snackbar_partial', {
              assigned: d.assigned,
              alreadyEnrolled: d.alreadyEnrolled,
              emailsSent: d.emailsSent,
              names: skippedNames.join(', ')
            })
          );
        } else {
          snackbar.success(
            t.get('audience.assign.snackbar_success', {
              assigned: d.assigned,
              alreadyEnrolled: d.alreadyEnrolled,
              emailsSent: d.emailsSent
            })
          );
        }
        this.success = true;
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  async resendAudienceInvite(data: TAudienceInviteByEmail) {
    return this.execute<ResendAudienceInviteRequest>({
      requestFn: () =>
        classroomio.organization.audience['resend-invite'].$post({
          json: data
        }),
      logContext: 'resending audience invite',
      onSuccess: (response) => {
        if (response.data.emailSent) {
          snackbar.success('audience.invite.resend_snackbar_success');
        } else {
          snackbar.error('audience.invite.resend_snackbar_email_failed');
        }
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  async revokeAudienceInvite(data: TAudienceInviteByEmail) {
    return this.execute<RevokeAudienceInviteRequest>({
      requestFn: () =>
        classroomio.organization.audience['revoke-invite'].$post({
          json: data
        }),
      logContext: 'revoking audience invite',
      onSuccess: () => {
        snackbar.success('audience.invite.revoke_snackbar_success');
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  /** Every row matching the current scope, for a client-side export. */
  async getAudienceExportRows(query: OrganizationAudienceQuery, memberIds?: number[]) {
    return this.execute<AudienceExportRequest>({
      requestFn: () =>
        classroomio.organization.audience.export.$get({
          query: {
            ...toAudienceBulkFilterQuery(query),
            memberIds: memberIds?.length ? memberIds.map(String) : undefined
          }
        }),
      logContext: 'building audience export',
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  /**
   * Exact count, target hash and sample for a filter-mode action. The hash is
   * passed back on apply so the server can prove the admin reviewed this set.
   */
  async previewBulkAudienceAction(filter: OrganizationAudienceQuery) {
    return this.execute<BulkAudiencePreviewRequest>({
      requestFn: () =>
        classroomio.organization.audience['bulk-preview'].$get({
          query: toAudienceBulkFilterQuery(filter)
        }),
      logContext: 'previewing bulk audience action',
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  async bulkAudienceAction(fields: TBulkAudienceAction) {
    const parsed = ZBulkAudienceAction.safeParse(fields);

    if (!parsed.success) {
      this.errors = mapZodErrorsToTranslations(parsed.error);
      return;
    }

    return this.execute<BulkAudienceActionRequest>({
      requestFn: () => classroomio.organization.audience['bulk-action'].$post({ json: parsed.data }),
      logContext: 'applying bulk audience action',
      onSuccess: (response) => {
        if (response.data.mode === 'completed') {
          void orgNavCountsApi.refresh();
        }
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  /**
   * One status read for a queued bulk action. The caller drives the loop, so a
   * closed dialog stops polling rather than the API class holding a timer.
   */
  async bulkAudienceActionStatus(jobId: string, pollCount = 0) {
    return this.execute<BulkAudienceActionStatusRequest>({
      requestFn: () =>
        classroomio.organization.audience['bulk-action'][':jobId'].$get({
          param: { jobId },
          query: { pollCount: String(pollCount) }
        }),
      logContext: 'reading bulk audience action status',
      onSuccess: (response) => {
        if (response.data.job.status === 'completed') {
          void orgNavCountsApi.refresh();
        }
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  async undoBulkAudienceAction(undoToken: string) {
    return this.execute<UndoBulkAudienceActionRequest>({
      requestFn: () => classroomio.organization.audience['bulk-action'].undo.$post({ json: { undoToken } }),
      logContext: 'undoing bulk audience action',
      onSuccess: () => {
        snackbar.success('audience.bulk.undo_success');
        void orgNavCountsApi.refresh();
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  async deleteAudienceMember(memberId: number) {
    return this.execute<DeleteAudienceMemberRequest>({
      requestFn: () =>
        classroomio.organization.audience[':memberId'].$delete({
          param: { memberId: memberId.toString() }
        }),
      logContext: 'removing audience member',
      onSuccess: () => {
        snackbar.success('audience.delete.snackbar_success');
        void orgNavCountsApi.refresh();
      },
      onError: (result) => {
        snackbar.error(result.message);
      }
    });
  }

  linkInvite = $state<OrgLinkInvite>(null);

  async getLinkInvite(roleId: number) {
    return this.execute<GetLinkInviteRequest>({
      requestFn: () => classroomio.organization['link-invite'].$get({ query: { roleId: roleId.toString() } }),
      logContext: 'fetching link invite',
      onSuccess: (response) => {
        this.linkInvite = response.data;
      }
    });
  }

  async generateLinkInvite(roleId: number) {
    return this.execute<CreateLinkInviteRequest>({
      requestFn: () => classroomio.organization['link-invite'].$post({ json: { roleId } }),
      logContext: 'generating link invite',
      onSuccess: (response) => {
        const wasNew = !this.linkInvite;
        this.linkInvite = response.data;

        if (wasNew) {
          snackbar.success('snackbar.link_invite.generated');
        }
      }
    });
  }

  async toggleLinkInvite(roleId: number, isRevoked: boolean) {
    return this.execute<ToggleLinkInviteRequest>({
      requestFn: () => classroomio.organization['link-invite'].$patch({ json: { roleId, isRevoked } }),
      logContext: 'toggling link invite',
      onSuccess: (response) => {
        this.linkInvite = response.data;
        snackbar.success(isRevoked ? 'snackbar.link_invite.disabled' : 'snackbar.link_invite.enabled');
      }
    });
  }
}

export const orgApi = new OrgApi();

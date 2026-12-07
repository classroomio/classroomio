import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { get } from 'svelte/store';
import { ErrorCodes } from '@cio/utils/constants';
import { STARTER_JOB_CONTINUE_AFTER_MS, STARTER_JOB_POLL_INTERVAL_MS } from '@cio/utils/constants/onboarding';
import { COURSE_BUILD_POLL_INTERVAL_MS, isCourseBuildActive } from '$features/course-build/utils/course-build-utils';
import { ZOnboardingBusiness, ZOnboardingCustomise, ZOnboardingWorkspace } from '@cio/utils/validation/onboarding';
import {
  BaseApiWithErrors,
  classroomio,
  getRequestBaseUrl,
  hasErrorCode,
  matchesError,
  toNormalizedApiError,
  type NormalizedApiError
} from '$lib/utils/services/api';
import { mapZodErrorsToTranslations } from '$lib/utils/validation/validation';
import { currentOrg } from '$lib/utils/store/org';
import { snackbar } from '$features/ui/snackbar/store';
import { ROUTE } from '$lib/utils/constants/routes';
import { ORG_CHOOSER_PATH } from '$features/app/utils/post-auth-destination';
import { ONBOARDING_SCREEN_ROUTES } from '../utils/constants';
import type {
  OnboardingBusinessDraftInput,
  OnboardingBusinessDraftRequest,
  OnboardingBusinessInput,
  OnboardingBusinessRequest,
  OnboardingCompleteRequest,
  OnboardingCompleteVia,
  OnboardingCustomiseInput,
  OnboardingCustomiseRequest,
  OnboardingSiteNameCheck,
  OnboardingStarterRegenerateRequest,
  OnboardingStarterRequest,
  OnboardingStarterStatus,
  OnboardingStartRequest,
  OnboardingState,
  OnboardingStateRequest,
  OnboardingTourRequest,
  OnboardingTourUpdateInput,
  WelcomeEmailPendingRequest,
  OnboardingWorkspaceInput,
  OnboardingWorkspaceRequest
} from '../utils/types';

export class OnboardingFlowApi extends BaseApiWithErrors {
  state = $state<OnboardingState | null>(null);
  starter = $state<OnboardingStarterStatus | null>(null);
  siteNameCheck = $state<OnboardingSiteNameCheck | null>(null);
  isCheckingSiteName = $state(false);
  isStarterMissing = $state(false);
  isRegenerating = $state(false);
  isNavigating = $state(false);
  isEmailVerificationRequired = $state(false);

  private siteNameRequestId = 0;
  private starterRegenerationCount = 0;
  private starterRefreshId = 0;
  private loadRequestId = 0;
  private tourWrites: Promise<unknown> = Promise.resolve();

  /**
   * Moves to `path` with `isNavigating` held until the next screen is there, so a primary button can show its loading
   * state for the whole route change. A navigation that fails releases the flag.
   */
  async navigateTo(path: string, options: { replaceState?: boolean } = {}) {
    this.isNavigating = true;

    try {
      await goto(resolve(path as '/', {}), options);
    } catch (error) {
      console.error('Error navigating during onboarding:', error);
    } finally {
      this.isNavigating = false;
    }
  }

  /** Loads the person's onboarding state and returns it. A newer load drops an older response; a failed request returns the state held before. */
  async load() {
    const requestId = ++this.loadRequestId;
    await this.execute<OnboardingStateRequest>({
      requestFn: () => classroomio.onboarding.state.$get(),
      logContext: 'loading onboarding state',
      onSuccess: (result) => {
        if (requestId !== this.loadRequestId) return;

        this.state = result.data;
        this.isEmailVerificationRequired = result.data.isEmailVerified === false && result.data.screen !== 'complete';
        this.syncOrg();
      }
    });

    if (requestId !== this.loadRequestId) return null;

    return this.state;
  }

  /**
   * Sends the person to the screen their session is on. A finished flow lands on the workspace's courses, or on the
   * organization chooser when no workspace can be resolved, so the page never waits on a destination that is not there.
   * A navigation that fails records the error, so the layout can offer a retry instead of the skeleton.
   */
  async goToScreen() {
    if (!this.state) return;

    try {
      if (this.state.screen === 'complete') {
        const siteName = this.state.organization?.siteName || get(currentOrg).siteName;
        const destination = siteName ? `/org/${siteName}/courses` : ORG_CHOOSER_PATH;
        await goto(resolve(destination as '/', {}), { replaceState: true });

        return;
      }

      const path = ONBOARDING_SCREEN_ROUTES[this.state.screen];
      await goto(resolve(path as '/', {}), { replaceState: true });
    } catch (error) {
      console.error('Error navigating during onboarding:', error);
      this.lastError = toNormalizedApiError(error);
    }
  }

  private syncOrg() {
    const organization = this.state?.organization;
    if (!organization) return;

    const activeOrgId = get(currentOrg).id;
    const isInFlow = window.location.pathname.startsWith(ROUTE.ONBOARDING);
    if (activeOrgId && activeOrgId !== organization.id && !isInFlow) return;

    currentOrg.update((current) => ({
      ...current,
      id: organization.id,
      name: organization.name,
      siteName: organization.siteName,
      avatarUrl: organization.avatarUrl,
      theme: organization.theme,
      landingpage: current.id === organization.id ? current.landingpage : {},
      plans: current.id === organization.id ? current.plans : []
    }));
  }

  private async handleFailure(error: NormalizedApiError) {
    if (hasErrorCode(error, ErrorCodes.ONBOARDING_PHASE_MISMATCH)) {
      await this.load();
      await this.goToScreen();

      return;
    }

    if (hasErrorCode(error, ErrorCodes.EMAIL_NOT_VERIFIED)) {
      this.isEmailVerificationRequired = true;
      snackbar.error('onboarding.v2.verify_email.required');

      return;
    }

    this.handleValidationError(error);

    if (!error.field) snackbar.error(error.message);
  }

  async markWelcomeEmailPending(): Promise<boolean> {
    const result = await this.execute<WelcomeEmailPendingRequest>({
      requestFn: () => classroomio.onboarding['welcome-email-pending'].$post({}),
      logContext: 'marking welcome email pending'
    });

    return result !== undefined;
  }

  /** Starts the onboarding session. A person whose email is not verified is held at the verification step, so nothing is sent. */
  async start(termsAccepted: boolean) {
    if (this.isEmailVerificationRequired) return false;

    const result = await this.execute<OnboardingStartRequest>({
      requestFn: () => classroomio.onboarding.start.$post({ json: { termsAccepted } }),
      logContext: 'starting onboarding',
      onSuccess: (response) => {
        this.state = response.data;
      },
      onError: (error) => this.handleFailure(error)
    });

    return result !== undefined;
  }

  async saveBusinessDraft(draft: OnboardingBusinessDraftInput) {
    await this.execute<OnboardingBusinessDraftRequest>({
      requestFn: () => classroomio.onboarding.business.draft.$put({ json: draft }),
      logContext: 'saving onboarding answers'
    });
  }

  /**
   * Last-chance save on `pagehide`, when the RPC client would be cancelled. `keepalive` lets the request
   * outlive the page, so answers typed just before a refresh are not lost.
   */
  async flushBusinessDraft(draft: OnboardingBusinessDraftInput) {
    try {
      await fetch(`${getRequestBaseUrl()}/onboarding/business/draft`, {
        method: 'PUT',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft)
      });
    } catch (error) {
      console.error('Error flushing onboarding answers:', error);
    }
  }

  async submitBusiness(business: OnboardingBusinessInput, options: { navigate?: boolean } = {}) {
    const parsed = ZOnboardingBusiness.safeParse(business);
    if (!parsed.success) {
      this.errors = mapZodErrorsToTranslations(parsed.error);

      return false;
    }

    this.errors = {};

    const result = await this.execute<OnboardingBusinessRequest>({
      requestFn: () => classroomio.onboarding.business.$post({ json: parsed.data }),
      logContext: 'submitting business answers',
      onSuccess: (response) => {
        this.state = response.data;
      },
      onError: (error) => this.handleFailure(error)
    });

    if (!result) return false;

    if (options.navigate !== false) await this.goToScreen();

    return true;
  }

  async checkSiteName(siteName: string) {
    const requestId = ++this.siteNameRequestId;
    this.isCheckingSiteName = true;

    try {
      const response = await classroomio.onboarding['site-name'].check.$post({ json: { siteName } });
      const result = (await response.json()) as { success: boolean; data?: OnboardingSiteNameCheck };
      if (requestId !== this.siteNameRequestId) return;

      this.siteNameCheck = result.success && result.data ? result.data : null;
    } catch (error) {
      console.error('Error checking site name:', error);
    } finally {
      if (requestId === this.siteNameRequestId) this.isCheckingSiteName = false;
    }
  }

  clearSiteNameCheck() {
    this.siteNameRequestId++;
    this.siteNameCheck = null;
    this.isCheckingSiteName = false;
  }

  async submitWorkspace(fields: OnboardingWorkspaceInput) {
    const parsed = ZOnboardingWorkspace.safeParse(fields);
    if (!parsed.success) {
      this.errors = mapZodErrorsToTranslations(parsed.error);

      return false;
    }

    this.errors = {};

    const result = await this.execute<OnboardingWorkspaceRequest>({
      requestFn: () => classroomio.onboarding.workspace.$post({ json: parsed.data }),
      logContext: 'creating workspace',
      onSuccess: (response) => {
        this.state = response.data;
        this.syncOrg();
      },
      onError: async (error) => {
        if (matchesError(error, { code: ErrorCodes.SITENAME_EXISTS })) {
          this.errors = { ...this.errors, siteName: 'validations.site_name.taken' };

          return;
        }

        if (matchesError(error, { field: 'siteName' })) {
          this.errors = { ...this.errors, siteName: error.message };

          return;
        }

        await this.handleFailure(error);
      }
    });

    if (!result) return false;

    await this.goToScreen();

    return true;
  }

  /** Reloads the starter. A response is dropped when a regeneration or a newer refresh started while it was in flight. */
  async refreshStarter() {
    const requestId = ++this.starterRefreshId;
    const regenerationCountAtStart = this.starterRegenerationCount;
    await this.execute<OnboardingStarterRequest>({
      requestFn: () => classroomio.onboarding.starter.$get(),
      logContext: 'loading starter courses',
      onSuccess: (result) => {
        if (regenerationCountAtStart !== this.starterRegenerationCount) return;
        if (requestId !== this.starterRefreshId) return;

        this.starter = result.data;
        this.isStarterMissing = false;
      },
      onError: (error) => {
        if (requestId !== this.starterRefreshId) return;

        this.isStarterMissing = hasErrorCode(error, ErrorCodes.ONBOARDING_STARTER_NOT_FOUND);
      }
    });
  }

  isStarterReady(now = Date.now()) {
    const starter = this.starter;
    if (!starter) return false;
    if (starter.status !== 'PENDING' && starter.status !== 'RUNNING') return true;

    return now - Date.parse(starter.startedAt ?? starter.createdAt) >= STARTER_JOB_CONTINUE_AFTER_MS;
  }

  /** Reloads the starter until its job and any course build it started have ended, or `signal` aborts. */
  async pollStarter(signal: AbortSignal) {
    while (!signal.aborted) {
      await this.refreshStarter();
      if (signal.aborted) return;
      if (this.isStarterMissing) return;

      const buildActive = isCourseBuildActive(this.starter?.build);
      if (this.starter && this.starter.status !== 'PENDING' && this.starter.status !== 'RUNNING' && !buildActive)
        return;

      const interval = buildActive ? COURSE_BUILD_POLL_INTERVAL_MS : STARTER_JOB_POLL_INTERVAL_MS;

      await new Promise<void>((done) => {
        const stopWaiting = () => {
          clearTimeout(timer);
          done();
        };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', stopWaiting);
          done();
        }, interval);

        signal.addEventListener('abort', stopWaiting, { once: true });
      });
    }
  }

  /**
   * Starts a fresh set of drafts and returns whether it started. The caller polls the new job. A second call while one
   * is in flight is ignored, and reaching the regeneration limit shows its own message.
   */
  async regenerateStarter(): Promise<boolean> {
    if (this.isRegenerating) return false;

    this.isRegenerating = true;
    const result = await this.execute<OnboardingStarterRegenerateRequest>({
      requestFn: () => classroomio.onboarding.starter.regenerate.$post(),
      logContext: 'regenerating starter courses',
      onSuccess: (response) => {
        this.starterRegenerationCount++;
        this.starter = response.data;
      },
      onError: async (error) => {
        if (hasErrorCode(error, ErrorCodes.ONBOARDING_REGENERATE_LIMIT)) {
          snackbar.error('onboarding.v2.preparing.try_again_limit');
          await this.refreshStarter();

          return;
        }

        await this.handleFailure(error);
      }
    });
    this.isRegenerating = false;

    return result !== undefined;
  }

  async applyCustomisation(input: OnboardingCustomiseInput) {
    const parsed = ZOnboardingCustomise.safeParse(input);
    if (!parsed.success) {
      this.errors = mapZodErrorsToTranslations(parsed.error);

      return false;
    }

    this.errors = {};

    const result = await this.execute<OnboardingCustomiseRequest>({
      requestFn: () => classroomio.onboarding.customise.$post({ json: parsed.data }),
      logContext: 'applying customisation',
      onSuccess: (response) => {
        this.state = response.data;
        this.syncOrg();
      },
      onError: (error) => this.handleFailure(error)
    });

    return Boolean(result);
  }

  async complete(via: OnboardingCompleteVia) {
    const result = await this.execute<OnboardingCompleteRequest>({
      requestFn: () => classroomio.onboarding.complete.$post({ json: { via } }),
      logContext: 'completing onboarding',
      onSuccess: (response) => {
        this.state = response.data;
      },
      onError: (error) => this.handleFailure(error)
    });

    if (!result) return false;

    const siteName = this.state?.organization?.siteName || get(currentOrg).siteName;
    if (!siteName) {
      await this.goToScreen();

      return true;
    }

    this.isNavigating = true;
    window.location.href = resolve(`/org/${siteName}/courses`, {});

    return true;
  }

  /** Saves a tour change once every earlier change has settled, so the stored status is always the person's last choice. */
  updateTour(update: OnboardingTourUpdateInput): Promise<boolean> {
    const write = this.tourWrites.then(() => this.sendTourUpdate(update));
    this.tourWrites = write.catch(() => undefined);

    return write;
  }

  private async sendTourUpdate(update: OnboardingTourUpdateInput): Promise<boolean> {
    const result = await this.execute<OnboardingTourRequest>({
      requestFn: () => classroomio.onboarding.tour.$put({ json: update }),
      logContext: 'updating tour',
      onSuccess: (result) => {
        if (this.state) this.state.tour = result.data;
      }
    });

    return result !== undefined;
  }
}

export const onboardingFlowApi = new OnboardingFlowApi();

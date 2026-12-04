import { ErrorCodes } from '@cio/utils/constants';
import { snackbar } from '$features/ui/snackbar/store';
import { BaseApi, classroomio, hasErrorCode } from '$lib/utils/services/api';

import { COURSE_BUILD_POLL_INTERVAL_MS, isCourseBuildActive } from '../utils/course-build-utils';
import type { CourseBuildSummary, LatestCourseBuildRequest, RetryCourseBuildRequest } from '../utils/types';

/** The organization's latest website course build, for the Courses page. */
class CourseBuildApi extends BaseApi {
  latest = $state<CourseBuildSummary | null>(null);
  isRetrying = $state(false);

  private poll: AbortController | null = null;
  private watchGeneration = 0;

  /**
   * Loads the latest build and returns whether the request succeeded. `signal` cancels the request, and a response that
   * arrives after it aborts is dropped. Storing the build also releases a retry waiting on its replacement summary.
   */
  async loadLatest(signal?: AbortSignal): Promise<boolean> {
    const result = await this.execute<LatestCourseBuildRequest>({
      requestFn: () =>
        classroomio.organization['course-build'].latest.$get(undefined, signal ? { init: { signal } } : undefined),
      logContext: 'loading the latest course build',
      onSuccess: (response) => {
        if (signal?.aborted) return;

        this.latest = response.data;
        this.isRetrying = false;
      }
    });

    return result !== undefined;
  }

  /** Reloads the latest build until it ends, replacing any poll already running. */
  watchLatest() {
    this.poll?.abort();
    const poll = new AbortController();
    this.poll = poll;
    void this.pollLatest(poll.signal);
  }

  /** Stops polling and forgets the loaded build, so another organization never shows it. */
  stopWatching() {
    this.watchGeneration++;
    this.poll?.abort();
    this.poll = null;
    this.latest = null;
    this.isRetrying = false;
  }

  /**
   * Starts a new build with the scope of the latest one, which ended without courses, then watches it. A conflict means
   * another tab already started one, so the card watches that build instead. Retrying stays unavailable until that
   * replacement summary is stored, so a second click cannot start another build. A card that stopped watching while the
   * request was in flight hears nothing and is not watched again; the build still runs. Returns whether a build is now
   * running.
   */
  async retry(): Promise<boolean> {
    if (this.isRetrying) return false;

    this.isRetrying = true;
    const generationAtStart = this.watchGeneration;
    let started = false;
    let conflict = false;
    await this.execute<RetryCourseBuildRequest>({
      requestFn: () => classroomio.organization['course-build'].retry.$post(),
      logContext: 'retrying the course build',
      onSuccess: () => {
        started = true;
      },
      onError: (error) => {
        if (generationAtStart !== this.watchGeneration) return;

        if (hasErrorCode(error, ErrorCodes.COURSE_BUILD_UNAVAILABLE)) {
          snackbar.error(error.message);

          return;
        }

        if (error.status === 409) {
          conflict = true;

          return;
        }

        if (hasErrorCode(error, ErrorCodes.EMAIL_NOT_VERIFIED)) {
          snackbar.error('onboarding.v2.verify_email.required');

          return;
        }

        snackbar.error('course_build.try_again_failed');
      }
    });
    const isStillWatched = generationAtStart === this.watchGeneration;
    if ((started || conflict) && isStillWatched) this.watchLatest();
    else this.isRetrying = false;

    return started;
  }

  /** Reloads the latest build until it ends or `signal` aborts. A failed read is tried again after the poll interval. */
  async pollLatest(signal: AbortSignal) {
    while (!signal.aborted) {
      const isLoaded = await this.loadLatest(signal);
      if (signal.aborted) return;
      if (isLoaded && !isCourseBuildActive(this.latest)) return;

      await new Promise<void>((done) => {
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          done();
        }, COURSE_BUILD_POLL_INTERVAL_MS);

        function onAbort() {
          clearTimeout(timer);
          done();
        }

        signal.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
}

export const courseBuildApi = new CourseBuildApi();

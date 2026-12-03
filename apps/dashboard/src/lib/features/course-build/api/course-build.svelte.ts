import { snackbar } from '$features/ui/snackbar/store';
import { BaseApi, classroomio } from '$lib/utils/services/api';

import { COURSE_BUILD_POLL_INTERVAL_MS, isCourseBuildActive } from '../utils/course-build-utils';
import type { CourseBuildSummary, LatestCourseBuildRequest, RetryCourseBuildRequest } from '../utils/types';

/** The organization's latest website course build, for the Courses page. */
class CourseBuildApi extends BaseApi {
  latest = $state<CourseBuildSummary | null>(null);
  isRetrying = $state(false);

  private poll: AbortController | null = null;
  private watchGeneration = 0;

  /** Loads the latest build and returns whether the request succeeded. A response that arrives after `signal` aborts is dropped. */
  async loadLatest(signal?: AbortSignal): Promise<boolean> {
    const result = await this.execute<LatestCourseBuildRequest>({
      requestFn: () => classroomio.organization['course-build'].latest.$get(),
      logContext: 'loading the latest course build',
      onSuccess: (response) => {
        if (signal?.aborted) return;

        this.latest = response.data;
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
  }

  /**
   * Starts a new build with the scope of the latest one, which ended without courses, then watches it. A conflict means
   * another tab already started one, so the card watches that build instead. A card that stopped watching while the
   * request was in flight is not watched again; the build still runs. Returns whether a build is now running.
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
        if (error.status === 409) {
          conflict = true;

          return;
        }

        snackbar.error('course_build.try_again_failed');
      }
    });
    const isStillWatched = generationAtStart === this.watchGeneration;
    if ((started || conflict) && isStillWatched) this.watchLatest();
    this.isRetrying = false;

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

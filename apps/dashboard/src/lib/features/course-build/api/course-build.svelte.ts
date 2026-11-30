import { snackbar } from '$features/ui/snackbar/store';
import { BaseApi, classroomio } from '$lib/utils/services/api';

import { COURSE_BUILD_POLL_INTERVAL_MS, isCourseBuildActive } from '../utils/course-build-utils';
import type { CourseBuildSummary, LatestCourseBuildRequest, RetryCourseBuildRequest } from '../utils/types';

/** The organization's latest website course build, for the Courses page. */
class CourseBuildApi extends BaseApi {
  latest = $state<CourseBuildSummary | null>(null);
  isRetrying = $state(false);

  private poll: AbortController | null = null;

  async loadLatest() {
    await this.execute<LatestCourseBuildRequest>({
      requestFn: () => classroomio.organization['course-build'].latest.$get(),
      logContext: 'loading the latest course build',
      onSuccess: (response) => {
        this.latest = response.data;
      }
    });
  }

  /** Reloads the latest build until it ends, replacing any poll already running. */
  watchLatest() {
    this.poll?.abort();
    const poll = new AbortController();
    this.poll = poll;
    void this.pollLatest(poll.signal);
  }

  stopWatching() {
    this.poll?.abort();
    this.poll = null;
  }

  /**
   * Starts a new build with the scope of the latest one, which ended without courses, then watches it. A conflict means
   * another tab already started one, so the card watches that build instead. Returns whether a build is now running.
   */
  async retry(): Promise<boolean> {
    if (this.isRetrying) return false;

    this.isRetrying = true;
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
    if (started || conflict) this.watchLatest();
    this.isRetrying = false;

    return started;
  }

  /** Reloads the latest build until it ends or `signal` aborts. */
  async pollLatest(signal: AbortSignal) {
    while (!signal.aborted) {
      await this.loadLatest();
      if (signal.aborted || !isCourseBuildActive(this.latest)) return;

      await new Promise<void>((done) => {
        const timer = setTimeout(done, COURSE_BUILD_POLL_INTERVAL_MS);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            done();
          },
          { once: true }
        );
      });
    }
  }
}

export const courseBuildApi = new CourseBuildApi();

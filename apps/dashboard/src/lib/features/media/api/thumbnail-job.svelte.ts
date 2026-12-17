import { JobPoller, jobsApi, type MediaJobEnvelope } from '$features/jobs';
import { t } from '$lib/utils/functions/translations';

import type { OrganizationAsset, ThumbnailJob } from '../utils/types';
import { mediaApi } from './media-manager.svelte';

function isActive(job: ThumbnailJob | null): boolean {
  return job?.status === 'queued' || job?.status === 'running';
}

/**
 * Follows the latest media job of one asset so the thumbnail dialogs can show what is running.
 * @param onCompleted called with the refreshed asset when a followed job completes.
 */
export class ThumbnailJobWatcher {
  job = $state<ThumbnailJob | null>(null);
  failureMessage = $state<string | null>(null);
  isStarting = $state(false);

  private poller: JobPoller<MediaJobEnvelope> | null = null;
  private watchToken = 0;

  constructor(private readonly onCompleted: (asset: OrganizationAsset) => void) {}

  get isProcessing(): boolean {
    return this.isStarting || isActive(this.job);
  }

  async attach(assetId: string): Promise<void> {
    const token = this.begin();
    const runs = await jobsApi.getMediaJobsForAsset(assetId);
    if (token !== this.watchToken) return;

    const latest = runs[0];
    if (!latest || !isActive(latest.job)) return;

    this.follow(assetId, latest.job.id, token);
  }

  async regenerate(assetId: string): Promise<void> {
    if (this.isProcessing) return;

    const token = this.begin();
    this.isStarting = true;
    try {
      const result = await mediaApi.regenerateThumbnails(assetId);
      if (token !== this.watchToken || !result) return;

      if ('conflict' in result) {
        this.isStarting = false;
        await this.attach(assetId);
        return;
      }

      this.follow(assetId, result.jobId, token);
    } finally {
      this.isStarting = false;
    }
  }

  stop(): void {
    this.begin();
    this.job = null;
  }

  private begin(): number {
    this.poller?.stop();
    this.poller = null;
    this.failureMessage = null;
    this.watchToken += 1;

    return this.watchToken;
  }

  private follow(assetId: string, jobId: string, token: number): void {
    this.poller = new JobPoller<MediaJobEnvelope>({
      fetch: () => jobsApi.getMediaJob(jobId),
      onUpdate: (envelope) => {
        if (token !== this.watchToken) return;

        this.job = envelope.job;
        if (isActive(envelope.job)) return;

        void this.settle(assetId, envelope.job, token);
      }
    });
    this.poller.start();
  }

  private async settle(assetId: string, job: ThumbnailJob, token: number): Promise<void> {
    if (job.status !== 'completed') {
      this.failureMessage = job.error?.message || t.get('media_manager.thumbnails.job_failed');
      return;
    }

    const refreshed = await mediaApi.refreshAsset(assetId);
    if (token !== this.watchToken || !refreshed) return;

    this.job = null;
    this.onCompleted(refreshed);
  }
}

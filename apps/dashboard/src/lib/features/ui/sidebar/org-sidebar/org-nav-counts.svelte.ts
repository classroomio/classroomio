import { BaseApi, classroomio } from '$lib/utils/services/api';

export type OrgNavCountKey = 'courses' | 'cohorts' | 'media' | 'tags' | 'audience';

export type OrgNavCounts = Record<OrgNavCountKey, number>;

class OrgNavCountsApi extends BaseApi {
  counts = $state<OrgNavCounts | null>(null);
  loadedOrgId = $state<string | null>(null);
  private inFlightOrgId: string | null = null;
  private latestRequestId = 0;

  reset() {
    this.counts = null;
    this.loadedOrgId = null;
    this.inFlightOrgId = null;
    this.latestRequestId += 1;
  }

  async ensureCounts(orgId: string) {
    if (!orgId) return;

    if (this.loadedOrgId === orgId && this.counts) {
      return;
    }

    if (this.inFlightOrgId === orgId) {
      return;
    }

    if (this.loadedOrgId !== orgId) {
      this.counts = null;
      this.loadedOrgId = null;
    }

    await this.fetchCounts(orgId);
  }

  async refresh() {
    if (!this.loadedOrgId) return;

    await this.fetchCounts(this.loadedOrgId);
  }

  private async fetchCounts(orgId: string) {
    this.inFlightOrgId = orgId;
    this.latestRequestId += 1;
    const requestId = this.latestRequestId;

    await this.execute<(typeof classroomio.organization)['nav-counts']['$get']>({
      requestFn: () => classroomio.organization['nav-counts'].$get(),
      logContext: 'fetching organization nav counts',
      onSuccess: (response) => {
        if (requestId !== this.latestRequestId) {
          return;
        }

        this.counts = response.data;
        this.loadedOrgId = orgId;
      }
    });

    if (requestId === this.latestRequestId) {
      this.inFlightOrgId = null;
    }
  }

  setCount(key: OrgNavCountKey, value: number) {
    if (!this.counts) return;

    this.counts = {
      ...this.counts,
      [key]: Math.max(0, value)
    };
  }

  adjustCount(key: OrgNavCountKey, delta: number) {
    if (!this.counts) return;

    this.setCount(key, this.counts[key] + delta);
  }
}

export const orgNavCountsApi = new OrgNavCountsApi();

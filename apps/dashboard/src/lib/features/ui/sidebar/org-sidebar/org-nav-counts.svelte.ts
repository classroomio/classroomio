import { BaseApi, classroomio } from '$lib/utils/services/api';
import type { GetOrgNavCountsRequest, OrgNavCountKey, OrgNavCounts } from './types';

export type { OrgNavCountKey, OrgNavCounts };

class OrgNavCountsApi extends BaseApi {
  counts = $state<OrgNavCounts | null>(null);
  loadedOrgId = $state<string | null>(null);
  private inFlightOrgId: string | null = null;
  private overrides: Partial<Record<OrgNavCountKey, number>> = {};
  private latestRequestId = 0;

  reset() {
    this.counts = null;
    this.loadedOrgId = null;
    this.inFlightOrgId = null;
    this.overrides = {};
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
      if (this.loadedOrgId !== null) {
        this.overrides = {};
      }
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

    await this.execute<GetOrgNavCountsRequest>({
      requestFn: () => classroomio.organization['nav-counts'].$get(),
      logContext: 'fetching organization nav counts',
      onSuccess: (response) => {
        if (requestId !== this.latestRequestId) {
          return;
        }

        this.counts = {
          ...response.data,
          ...this.overrides
        };
        this.loadedOrgId = orgId;
      }
    });

    if (requestId === this.latestRequestId) {
      this.inFlightOrgId = null;
    }
  }

  setCount(key: OrgNavCountKey, value: number) {
    const safeValue = Math.max(0, value);
    this.overrides[key] = safeValue;

    if (this.counts) {
      this.counts = {
        ...this.counts,
        [key]: safeValue
      };
    }
  }

  adjustCount(key: OrgNavCountKey, delta: number) {
    if (!this.counts) return;

    this.setCount(key, this.counts[key] + delta);
  }
}

export const orgNavCountsApi = new OrgNavCountsApi();

import { BaseApi, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import type {
  GetTranscriptionHistoryRequest,
  GetTranscriptionRequest,
  TranscriptionHistoryData,
  TranscriptionSummaryData,
  UpdateTranscriptionRequest
} from '../utils/types';

class TranscriptionApi extends BaseApi {
  summary = $state<TranscriptionSummaryData | null>(null);
  summaryOrgId = $state<string | null>(null);
  history = $state<TranscriptionHistoryData | null>(null);
  isSaving = $state(false);
  private pendingSummary: { orgId: string; request: Promise<void> } | null = null;

  /** Loads the organization's switch and the account's minutes, reusing what is already loaded for that org. */
  async ensureSummary(orgId: string) {
    if (this.summaryOrgId === orgId && this.summary) return;
    if (this.pendingSummary?.orgId === orgId) return this.pendingSummary.request;

    const request = this.fetchSummary(orgId).finally(() => {
      if (this.pendingSummary?.request === request) this.pendingSummary = null;
    });
    this.pendingSummary = { orgId, request };

    return request;
  }

  async fetchSummary(orgId: string) {
    await this.execute<GetTranscriptionRequest>({
      requestFn: () => classroomio.organization.transcription.$get(),
      logContext: 'fetching transcription settings',
      onSuccess: (result) => {
        this.summary = result.data;
        this.summaryOrgId = orgId;
      }
    });
  }

  async fetchHistory() {
    await this.execute<GetTranscriptionHistoryRequest>({
      requestFn: () => classroomio.organization.transcription.history.$get(),
      logContext: 'fetching transcription history',
      onSuccess: (result) => {
        this.history = result.data;
      }
    });
  }

  async setEnabled(orgId: string, enabled: boolean) {
    this.isSaving = true;

    try {
      await this.execute<UpdateTranscriptionRequest>({
        requestFn: () => classroomio.organization.transcription.$put({ json: { enabled } }),
        logContext: 'updating transcription settings',
        onSuccess: (result) => {
          this.summary = result.data;
          this.summaryOrgId = orgId;
          snackbar.success(enabled ? 'snackbar.transcription.enabled' : 'snackbar.transcription.disabled');
        },
        onError: () => {
          snackbar.error('snackbar.transcription.update_failed');
        }
      });
    } finally {
      this.isSaving = false;
    }
  }
}

export const transcriptionApi = new TranscriptionApi();

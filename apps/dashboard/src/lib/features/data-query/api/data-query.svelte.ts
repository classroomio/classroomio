import { DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';
import { BaseApiWithErrors, classroomio, toNormalizedApiError } from '$lib/utils/services/api';
import type { RequestConfig } from '$lib/utils/services/api/types';
import { snackbar } from '$features/ui/snackbar/store';
import type {
  DataQueryError,
  DataQueryResult,
  DataQuerySchema,
  DataQueryStatus,
  GetDataQuerySchemaRequest,
  RunDataQueryRequest
} from '../utils/types';
import { getExportFileName, toDataQueryError } from '../utils/data-query-utils';

// The server stops a query after 5 s and an export after 30 s; leave room for the round trip.
const QUERY_REQUEST: RequestConfig = { timeout: 15_000, retries: 0 };
const EXPORT_REQUEST: RequestConfig = { timeout: 60_000, retries: 0 };

export class DataQueryApi extends BaseApiWithErrors {
  schema = $state<DataQuerySchema | null>(null);
  result = $state<DataQueryResult | null>(null);
  queryError = $state<DataQueryError | null>(null);
  exportError = $state<DataQueryError | null>(null);
  status = $state<DataQueryStatus>('idle');
  isExporting = $state(false);
  /** The query text the current result or error belongs to. */
  ranQuery = $state('');

  private controller: AbortController | null = null;
  private runId = 0;

  /** Forgets everything from the previous organization. */
  clear() {
    this.controller?.abort();
    this.controller = null;
    this.runId++;
    this.schema = null;
    this.result = null;
    this.queryError = null;
    this.exportError = null;
    this.status = 'idle';
    this.ranQuery = '';
  }

  async loadSchema() {
    await this.execute<GetDataQuerySchemaRequest>({
      requestFn: () => classroomio['data-query'].schema.$get(),
      logContext: 'loading the data query schema',
      onSuccess: (response) => {
        this.schema = response.data;
      }
    });
  }

  async run(query: string) {
    this.controller?.abort();
    const controller = new AbortController();
    const runId = ++this.runId;
    this.controller = controller;
    this.status = 'running';
    this.result = null;
    this.queryError = null;
    this.exportError = null;
    this.ranQuery = query;

    await this.execute<RunDataQueryRequest>({
      requestFn: () =>
        classroomio['data-query'].query.$post(
          { json: { query, limit: DATA_QUERY_LIMITS.maxRows } },
          { init: { ...QUERY_REQUEST, signal: controller.signal } }
        ),
      logContext: 'running a data query',
      onSuccess: (response) => {
        if (runId !== this.runId) return;
        this.result = response.data;
        this.status = 'done';
      },
      onError: (error) => {
        if (runId !== this.runId) return;
        this.queryError = toDataQueryError(error.raw, error.message) ?? { code: null, message: error.message };
        this.status = 'error';
      }
    });

    if (runId === this.runId) this.controller = null;
  }

  /** Stops waiting for the running query. The server stops it at its own timeout. */
  cancel() {
    if (!this.controller) return;
    this.controller.abort();
    this.controller = null;
    this.runId++;
    this.status = 'cancelled';
  }

  async exportCsv(query: string) {
    this.isExporting = true;
    this.exportError = null;
    try {
      const response = await classroomio['data-query'].export.$post({ json: { query } }, { init: EXPORT_REQUEST });
      const blob = await response.blob();
      const url = URL.createObjectURL(new Blob([blob], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = getExportFileName();
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      const normalized = toNormalizedApiError(error);
      const queryError = toDataQueryError(normalized.raw, normalized.message);
      if (queryError) {
        this.exportError = queryError;
      } else {
        snackbar.error('automation.data.export_failed');
      }
    } finally {
      this.isExporting = false;
    }
  }
}

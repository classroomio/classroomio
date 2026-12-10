import type { DataQueryErrorCode } from '@cio/utils/constants/data-query';
import { classroomio, type InferResponseType } from '$lib/utils/services/api';

export type GetDataQuerySchemaRequest = (typeof classroomio)['data-query']['schema']['$get'];
export type RunDataQueryRequest = (typeof classroomio)['data-query']['query']['$post'];
export type ExportDataQueryRequest = (typeof classroomio)['data-query']['export']['$post'];

export type GetDataQuerySchemaSuccess = Extract<InferResponseType<GetDataQuerySchemaRequest>, { success: true }>;
export type RunDataQuerySuccess = Extract<InferResponseType<RunDataQueryRequest>, { success: true }>;

export type DataQuerySchema = GetDataQuerySchemaSuccess['data'];
export type DataQueryDataset = DataQuerySchema['datasets'][number];
export type DataQueryColumn = DataQueryDataset['columns'][number];
export type DataQueryResult = RunDataQuerySuccess['data'];

export type DataQueryError = {
  /** Null for failures that are not data query errors, such as a lost session. */
  code: DataQueryErrorCode | null;
  message: string;
  line?: number;
  column?: number;
  expected?: string[];
  suggestions?: string[];
  retryAfterSeconds?: number;
};

export type DataQueryStatus = 'idle' | 'running' | 'done' | 'error' | 'cancelled';

export type HighlightKind = 'keyword' | 'function' | 'string' | 'number' | 'plain';
export type HighlightSegment = { kind: HighlightKind; text: string };

export type CompletionKind = 'dataset' | 'column' | 'function' | 'keyword';
export type CompletionItem = { label: string; kind: CompletionKind; detail?: string; pii?: boolean };
export type CompletionContext = { from: number; to: number; prefix: string; qualifier: string | null };

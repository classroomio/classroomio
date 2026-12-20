import type { InferResponseType } from '@cio/api/rpc-types';

import type { ApiClient } from '@/feature/common/api/api-client';

type Success<Response> = Extract<Response, { success: true }>;

type AudienceImport = Success<InferResponseType<ApiClient['organization']['audience']['import']['$post'], 201>>['data'];

export type StudentImportRow = AudienceImport['rows'][number];

export type LoginActivityDay = Success<
  InferResponseType<ApiClient['dash']['login-activity']['$get'], 200>
>['data'][number];

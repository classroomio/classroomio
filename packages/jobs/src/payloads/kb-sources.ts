import * as z from 'zod';

/**
 * Payload for the `kb-sources` queue's `sync-source` job. The run row already holds the source,
 * kind and trigger, so the worker only needs its id.
 */
export const ZKbSourceSyncPayload = z.object({
  runId: z.string().uuid(),
  sourceId: z.string().uuid(),
  organizationId: z.string().uuid()
});
export type TKbSourceSyncPayload = z.infer<typeof ZKbSourceSyncPayload>;

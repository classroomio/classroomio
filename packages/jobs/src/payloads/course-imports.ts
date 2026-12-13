import * as z from 'zod';

/**
 * Payload for the `course-imports` queue. Ids only: the worker re-reads the run, scoped to the organization,
 * and loads the package from storage.
 */
export const ZMigrationRunPayload = z.object({
  organizationId: z.uuid(),
  runId: z.uuid()
});
export type TMigrationRunPayload = z.infer<typeof ZMigrationRunPayload>;

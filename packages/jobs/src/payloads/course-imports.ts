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

/** A launch of a finished run; the worker skips the job unless launchId is still the run's current launch. */
export const ZMigrationLaunchPayload = z.object({
  organizationId: z.uuid(),
  runId: z.uuid(),
  launchId: z.uuid()
});
export type TMigrationLaunchPayload = z.infer<typeof ZMigrationLaunchPayload>;

/** Ends migration runs and launches left unfinished this long with no live job. */
export const ZMigrationRunReapPayload = z.object({
  staleAfterMinutes: z.number().int().positive().default(30)
});
export type TMigrationRunReapPayload = z.infer<typeof ZMigrationRunReapPayload>;

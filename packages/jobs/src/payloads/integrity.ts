import * as z from 'zod';

export const ZIntegrityCheckSubmissionPayload = z.object({
  checkId: z.string().uuid(),
  organizationId: z.string().uuid()
});
export type TIntegrityCheckSubmissionPayload = z.infer<typeof ZIntegrityCheckSubmissionPayload>;

export const ZIntegrityRecheckExercisePayload = z.object({
  exerciseId: z.string().uuid(),
  organizationId: z.string().uuid(),
  trigger: z.enum(['recheck', 'due_date']),
  requestedBy: z.string().uuid().nullable(),
  dueBy: z.string().nullable().default(null)
});
export type TIntegrityRecheckExercisePayload = z.infer<typeof ZIntegrityRecheckExercisePayload>;

export const ZIntegrityDeleteEngineDocumentsPayload = z.object({
  organizationId: z.string().uuid(),
  documentIds: z.array(z.string().uuid()).min(1).max(5_000)
});
export type TIntegrityDeleteEngineDocumentsPayload = z.infer<typeof ZIntegrityDeleteEngineDocumentsPayload>;

export const ZIntegrityPurgeEngineTenantPayload = z.object({
  organizationId: z.string().uuid()
});
export type TIntegrityPurgeEngineTenantPayload = z.infer<typeof ZIntegrityPurgeEngineTenantPayload>;

export const ZIntegrityDueRecheckPayload = z.object({
  graceMinutes: z.number().int().min(0).default(60),
  lookbackDays: z.number().int().min(1).default(7),
  staleProcessingMinutes: z.number().int().min(10).default(120)
});
export type TIntegrityDueRecheckPayload = z.infer<typeof ZIntegrityDueRecheckPayload>;

export const ZIntegrityRetentionPayload = z.object({
  batchSize: z.number().int().min(1).max(5_000).default(1_000)
});
export type TIntegrityRetentionPayload = z.infer<typeof ZIntegrityRetentionPayload>;

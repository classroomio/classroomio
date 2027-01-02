import * as z from 'zod';

export const KB_SOURCE_PROVIDERS = ['notion', 'confluence'] as const;
export const KB_SOURCE_SCHEDULES = ['hourly', 'daily', 'manual'] as const;

export const ZKbSourceProvider = z.enum(KB_SOURCE_PROVIDERS);
export const ZKbSourceSchedule = z.enum(KB_SOURCE_SCHEDULES);

export const ZKbSourceIdParam = z.object({
  sourceId: z.string().uuid()
});
export type TKbSourceIdParam = z.infer<typeof ZKbSourceIdParam>;

export const ZKbSourceOAuthStart = z.object({
  provider: ZKbSourceProvider
});
export type TKbSourceOAuthStart = z.infer<typeof ZKbSourceOAuthStart>;

export const ZKbSourceOAuthComplete = z.object({
  provider: ZKbSourceProvider,
  code: z.string().min(1).max(2048),
  state: z.string().min(1).max(4096)
});
export type TKbSourceOAuthComplete = z.infer<typeof ZKbSourceOAuthComplete>;

export const ZKbSourceContainerSelection = z.object({
  externalId: z.string().min(1).max(255),
  isSynced: z.boolean(),
  targetSpaceId: z.string().uuid().nullable()
});

export const ZKbSourceImport = z.object({
  containers: z.array(ZKbSourceContainerSelection).min(1).max(500)
});
export type TKbSourceImport = z.infer<typeof ZKbSourceImport>;

export const ZKbSourceUpdate = z.object({
  schedule: ZKbSourceSchedule.optional(),
  skipRestricted: z.boolean().optional(),
  flagLessons: z.boolean().optional(),
  containers: z.array(ZKbSourceContainerSelection).max(500).optional()
});
export type TKbSourceUpdate = z.infer<typeof ZKbSourceUpdate>;

import * as z from 'zod';

export const ZPublicApiUpdateTranscription = z.object({
  enabled: z.boolean().describe('Transcribe uploaded videos automatically for the organization. Off by default.')
});
export type TPublicApiUpdateTranscription = z.infer<typeof ZPublicApiUpdateTranscription>;

// Response shape for OpenAPI docs only; handlers don't validate against it.
export const ZPublicApiTranscriptionResponse = z.object({
  enabled: z
    .boolean()
    .describe('Whether admins and tutors can transcribe videos in this organization. Off by default.'),
  planName: z.string().nullable(),
  metered: z.boolean().describe('False on self-hosted installs, where transcription minutes are not counted.'),
  monthlyMinutes: z.number().int().nullable().describe('Minutes the plan includes each month; null when unlimited.'),
  monthlyMinutesUsed: z.number().int().describe('Included minutes used this month.'),
  monthlyMinutesRemaining: z
    .number()
    .int()
    .nullable()
    .describe('Included minutes left this month; null when unlimited.'),
  purchasedMinutes: z
    .number()
    .int()
    .describe('Bought minutes left. They never expire and are used after included ones.'),
  pendingMinutes: z.number().int().describe('Minutes held by transcriptions that are queued or running.'),
  availableMinutes: z
    .number()
    .int()
    .nullable()
    .describe('Minutes a new transcription can use now, after pending ones; null when unlimited.'),
  minutesUsedThisMonth: z.number().int().describe('Every minute transcribed this month, whatever paid for it.'),
  periodStart: z.string().describe('Start of the current month (UTC), when included minutes reset.'),
  periodEnd: z.string().describe('Start of next month (UTC).'),
  canBuyMinutes: z.boolean().describe('Whether the plan can buy minutes. Buying happens in the dashboard.'),
  welcomeMinutesGranted: z.boolean().describe('Whether the account has had its one-time welcome minutes.')
});
export type TPublicApiTranscriptionResponse = z.infer<typeof ZPublicApiTranscriptionResponse>;

export const ZPublicApiTranscribeAssetResponse = z.object({
  jobId: z.string().uuid().describe('The media job transcribing the video. Read the asset again once it is done.'),
  status: z.string().describe('Job status when it was queued.')
});
export type TPublicApiTranscribeAssetResponse = z.infer<typeof ZPublicApiTranscribeAssetResponse>;

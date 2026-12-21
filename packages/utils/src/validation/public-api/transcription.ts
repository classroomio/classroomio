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

// Response shape for OpenAPI docs only; handlers don't validate against it.
export const ZPublicApiTranscriptionHistoryResponse = z.object({
  usage: z
    .array(
      z.object({
        id: z.number().int(),
        orgId: z
          .string()
          .uuid()
          .nullable()
          .describe('The organization whose video was transcribed; null once it was deleted.'),
        orgName: z.string().nullable().describe('Name of that organization; null once it was deleted.'),
        assetId: z.string().uuid().nullable(),
        assetTitle: z.string().nullable().describe('Video title; null when the video was deleted.'),
        triggeredByName: z.string().nullable(),
        durationSeconds: z.number().int(),
        minutes: z.number().int().describe('Minutes this transcription used.'),
        allowanceMinutes: z.number().int().describe("Minutes paid from the month's included minutes."),
        purchasedMinutes: z.number().int().describe('Minutes paid from bought minutes.'),
        unpaidMinutes: z.number().int().describe('Minutes nothing covered; these are not charged later.'),
        createdAt: z.string()
      })
    )
    .describe('Transcribed videos across the account, newest first.'),
  purchases: z
    .array(
      z.object({
        id: z.number().int(),
        minutes: z.number().int(),
        amountCents: z.number().int(),
        currency: z.string(),
        refundedAt: z.string().nullable().describe('When the pack was refunded; its unspent minutes were removed.'),
        createdAt: z.string()
      })
    )
    .describe('Bought transcription packs across the account, newest first.')
});
export type TPublicApiTranscriptionHistoryResponse = z.infer<typeof ZPublicApiTranscriptionHistoryResponse>;

export const ZPublicApiTranscribeAssetResponse = z.object({
  jobId: z.string().uuid().describe('The media job transcribing the video. Read the asset again once it is done.'),
  status: z.string().describe('Job status when it was queued.')
});
export type TPublicApiTranscribeAssetResponse = z.infer<typeof ZPublicApiTranscribeAssetResponse>;

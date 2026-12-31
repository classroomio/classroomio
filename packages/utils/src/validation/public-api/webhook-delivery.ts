import * as z from 'zod';

import { WEBHOOK_DELIVERY_STATUSES, WEBHOOK_EVENT_TYPES } from '../../constants/webhook';

const DELIVERY_CURSOR_PATTERN =
  /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)\|[A-Za-z0-9_-]{1,64}$/;

function isRealTimestamp(value: string): boolean {
  if (Number.isNaN(Date.parse(value))) return false;

  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day));

  return date.getUTCMonth() === month! - 1 && date.getUTCDate() === day;
}

const ZDeliveryEventType = z.enum([...WEBHOOK_EVENT_TYPES, 'webhook.test']);

export const ZPublicApiWebhookDeliveriesQuery = z.object({
  webhookId: z.uuid().optional().describe('Only deliveries to this webhook endpoint'),
  status: z.enum(WEBHOOK_DELIVERY_STATUSES).optional().describe('Only deliveries in this status'),
  eventType: ZDeliveryEventType.optional().describe('Only deliveries of this event type'),
  from: z.iso.datetime({ offset: true }).optional().describe('Only deliveries created at or after this time'),
  to: z.iso.datetime({ offset: true }).optional().describe('Only deliveries created at or before this time'),
  cursor: z
    .string()
    .max(120)
    .regex(DELIVERY_CURSOR_PATTERN, 'cursor must be a nextCursor value')
    .refine((cursor) => isRealTimestamp(cursor.slice(0, cursor.lastIndexOf('|'))), {
      message: 'cursor must be a nextCursor value'
    })
    .optional()
    .describe('data.nextCursor from the previous page; omit for the newest deliveries'),
  limit: z.coerce.number().int().min(1).max(100).default(20).describe('Deliveries per page, 1-100. Default: 20.')
});
export type TPublicApiWebhookDeliveriesQuery = z.infer<typeof ZPublicApiWebhookDeliveriesQuery>;

export const ZPublicApiWebhookDeliveryParam = z.object({
  deliveryId: z.string().min(1).max(64).describe('Delivery id from the delivery list')
});
export type TPublicApiWebhookDeliveryParam = z.infer<typeof ZPublicApiWebhookDeliveryParam>;

export const ZPublicApiWebhookDeliverySummaryResponse = z.object({
  id: z.string(),
  webhookId: z.uuid(),
  eventId: z.string().describe('Event id, stable across retries and redeliveries; use it to dedupe'),
  eventType: z.string(),
  status: z.enum(WEBHOOK_DELIVERY_STATUSES),
  attempt: z.number().int(),
  isTest: z.boolean(),
  responseStatus: z.number().int().nullable(),
  durationMs: z.number().int().nullable(),
  errorMessage: z.string().nullable(),
  nextAttemptAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  createdAt: z.string()
});
export type TPublicApiWebhookDeliverySummaryResponse = z.infer<typeof ZPublicApiWebhookDeliverySummaryResponse>;

export const ZPublicApiWebhookDeliveriesResponse = z.object({
  items: z.array(ZPublicApiWebhookDeliverySummaryResponse),
  nextCursor: z.string().nullable().describe('Pass back as cursor for older deliveries; null on the last page')
});
export type TPublicApiWebhookDeliveriesResponse = z.infer<typeof ZPublicApiWebhookDeliveriesResponse>;

export const ZPublicApiWebhookDeliveryDetailResponse = ZPublicApiWebhookDeliverySummaryResponse.extend({
  requestHeaders: z
    .record(z.string(), z.string())
    .describe('Headers sent with the last attempt; credential-like values are masked'),
  responseBody: z
    .string()
    .nullable()
    .describe('Start of the receiver response to the last attempt, limited to 2,048 characters, with secrets masked'),
  payload: z.record(z.string(), z.unknown()).describe('The event envelope that was sent')
});
export type TPublicApiWebhookDeliveryDetailResponse = z.infer<typeof ZPublicApiWebhookDeliveryDetailResponse>;

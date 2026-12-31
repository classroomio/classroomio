import { z } from 'zod';

export const ZUpdateTranscriptionSettings = z.object({
  enabled: z.boolean()
});
export type TUpdateTranscriptionSettings = z.infer<typeof ZUpdateTranscriptionSettings>;

export const ZTranscriptionPurchase = z.object({
  orgId: z.string().uuid(),
  triggeredBy: z.string().uuid().nullable().optional(),
  providerOrderId: z.string().min(1),
  productId: z.string().min(1),
  amountCents: z.number().int().nonnegative(),
  currency: z.string().default('USD'),
  payload: z.record(z.string(), z.unknown()).optional()
});
export type TTranscriptionPurchase = z.infer<typeof ZTranscriptionPurchase>;

export const ZTranscriptionRefund = z.object({
  providerOrderId: z.string().min(1)
});
export type TTranscriptionRefund = z.infer<typeof ZTranscriptionRefund>;

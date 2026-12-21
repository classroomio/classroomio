import { zValidator } from '@hono/zod-validator';

import { Hono } from '@api/utils/hono';
import { apiKeyMiddleware } from '@api/middlewares/api-key';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { handleError } from '@api/utils/errors';
import {
  getTranscriptionHistory,
  getTranscriptionSummary,
  recordTranscriptionPurchase,
  refundTranscriptionPurchase,
  setTranscriptionEnabled
} from '@cio/core/services/transcription/transcription-minutes';
import {
  ZTranscriptionPurchase,
  ZTranscriptionRefund,
  ZUpdateTranscriptionSettings
} from '@cio/utils/validation/organization';
import { ZPublicApiPaginationQuery } from '@cio/utils/validation/public-api';

/**
 * Video transcription settings and minutes.
 *
 * GET  /organization/transcription           — admins and tutors: the switch and the account's minutes.
 * PUT  /organization/transcription           — admins: turn transcription on or off for the organization.
 * GET  /organization/transcription/history   — admins: a page of charged runs and bought packs; a non-primary academy sees only its own runs.
 * POST /organization/transcription/purchase  — server key only: the Polar webhook records a paid pack.
 * POST /organization/transcription/refund    — server key only: the Polar webhook records a refunded pack.
 */
export const organizationTranscriptionRouter = new Hono()
  .get('/', authMiddleware, orgTeamMemberMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const summary = await getTranscriptionSummary(orgId);

      return c.json({ success: true as const, data: summary });
    } catch (error) {
      return handleError(c, error, 'Failed to fetch transcription settings');
    }
  })
  .put('/', authMiddleware, orgAdminMiddleware, zValidator('json', ZUpdateTranscriptionSettings), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const { enabled } = c.req.valid('json');
      const summary = await setTranscriptionEnabled(orgId, enabled);

      return c.json({ success: true as const, data: summary });
    } catch (error) {
      return handleError(c, error, 'Failed to update transcription settings');
    }
  })
  .get('/history', authMiddleware, orgAdminMiddleware, zValidator('query', ZPublicApiPaginationQuery), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const history = await getTranscriptionHistory(orgId, c.req.valid('query'));

      return c.json({ success: true as const, data: history });
    } catch (error) {
      return handleError(c, error, 'Failed to fetch transcription history');
    }
  })
  .post('/purchase', apiKeyMiddleware, zValidator('json', ZTranscriptionPurchase), async (c) => {
    try {
      const body = c.req.valid('json');
      const result = await recordTranscriptionPurchase({
        orgId: body.orgId,
        triggeredBy: body.triggeredBy ?? null,
        providerOrderId: body.providerOrderId,
        productId: body.productId,
        amountCents: body.amountCents,
        currency: body.currency,
        payload: body.payload
      });

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to record transcription purchase');
    }
  })
  .post('/refund', apiKeyMiddleware, zValidator('json', ZTranscriptionRefund), async (c) => {
    try {
      const { providerOrderId } = c.req.valid('json');
      const result = await refundTranscriptionPurchase(providerOrderId);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to refund transcription purchase');
    }
  });

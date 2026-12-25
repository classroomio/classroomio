import { zValidator } from '@hono/zod-validator';

import { Hono } from '@api/utils/hono';
import { apiKeyMiddleware } from '@api/middlewares/api-key';
import { handleError } from '@api/utils/errors';
import { ZAgentCreditPurchase, ZAgentCreditRefund } from '@cio/utils/validation/agent';
import { recordCreditPurchase, refundCreditPurchase } from '@api/services/agent/credit-purchase';

/**
 * Records a Polar token-pack purchase. Server-to-server only: the dashboard Polar
 * webhook verifies the order payload signature before calling this route.
 */
export const agentCreditsPurchaseRouter = new Hono()
  .post('/credits/purchase', apiKeyMiddleware, zValidator('json', ZAgentCreditPurchase), async (c) => {
    try {
      const body = c.req.valid('json');
      const purchase = await recordCreditPurchase(body);

      return c.json({ success: true as const, data: purchase });
    } catch (error) {
      return handleError(c, error, 'Failed to record credit purchase');
    }
  })
  .post('/credits/refund', apiKeyMiddleware, zValidator('json', ZAgentCreditRefund), async (c) => {
    try {
      const { providerOrderId } = c.req.valid('json');
      const result = await refundCreditPurchase(providerOrderId);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to refund credit purchase');
    }
  });

import {
  ZPublicApiWebhookDeliveriesQuery,
  ZPublicApiWebhookDeliveriesResponse,
  ZPublicApiWebhookDeliveryDetailResponse,
  ZPublicApiWebhookDeliveryParam,
  ZPublicApiWebhookDeliverySummaryResponse
} from '@cio/utils/validation/public-api';
import { describeRoute, validator } from 'hono-openapi';

import {
  getWebhookDeliveryPublicService,
  listWebhookDeliveriesPublicService,
  redeliverWebhookDeliveryPublicService
} from '@api/services/v1/webhooks/deliveries';
import { handlePublicApiError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { WEBHOOK_DELIVERY_LOG_RULE, WEBHOOK_DELIVERIES_TAG, webhookDeliveryForbidden } from './docs';

export const v1WebhookDeliveriesRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `List deliveries to the organization's webhook endpoints, newest first, with optional filters and cursor paging. Deliveries are kept for 30 days; ${WEBHOOK_DELIVERY_LOG_RULE}.`,
      tags: [WEBHOOK_DELIVERIES_TAG],
      responses: {
        200: jsonResponse('A page of deliveries', itemResponse(ZPublicApiWebhookDeliveriesResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: webhookDeliveryForbidden('organization:read'),
        429: mcpRateLimitResponse
      }
    }),
    validator('query', ZPublicApiWebhookDeliveriesQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const query = c.req.valid('query');
        const page = await listWebhookDeliveriesPublicService(orgId, actorId, query);

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list webhook deliveries');
      }
    }
  )
  .get(
    '/:deliveryId',
    describeRoute({
      description: `Get one delivery with its headers, the start of the receiver's response and the event payload, with secrets masked; ${WEBHOOK_DELIVERY_LOG_RULE}.`,
      tags: [WEBHOOK_DELIVERIES_TAG],
      responses: {
        200: jsonResponse('The delivery', itemResponse(ZPublicApiWebhookDeliveryDetailResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: webhookDeliveryForbidden('organization:read'),
        404: {
          description: 'The organization has no delivery with this id, including one already deleted after 30 days'
        },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiWebhookDeliveryParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const delivery = await getWebhookDeliveryPublicService(orgId, actorId, params);

        return c.json({ success: true, data: delivery }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get webhook delivery');
      }
    }
  )
  .post(
    '/:deliveryId/redeliver',
    describeRoute({
      description: `Queue another attempt for a delivery, including one that gave up. The event id stays the same so receivers can dedupe; ${WEBHOOK_DELIVERY_LOG_RULE}.`,
      tags: [WEBHOOK_DELIVERIES_TAG],
      responses: {
        200: jsonResponse(
          'The delivery, queued for another attempt',
          itemResponse(ZPublicApiWebhookDeliverySummaryResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: webhookDeliveryForbidden('organization:write'),
        404: {
          description: 'The organization has no delivery with this id, including one already deleted after 30 days'
        },
        409: { description: 'The webhook endpoint is disabled, or the delivery is still pending' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiWebhookDeliveryParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const delivery = await redeliverWebhookDeliveryPublicService(orgId, actorId, params);

        return c.json({ success: true, data: delivery }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to redeliver webhook');
      }
    }
  );

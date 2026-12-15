import { ZPublicApiWebhookDeliveriesQuery, ZPublicApiWebhookDeliveryParam } from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

const ORG_ADMIN_RULE = 'the API key creator must be an org admin';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false };

export const ZListWebhookDeliveriesToolInput = ZPublicApiWebhookDeliveriesQuery;

export const ZGetWebhookDeliveryToolInput = ZPublicApiWebhookDeliveryParam;

export const ZRedeliverWebhookDeliveryToolInput = ZPublicApiWebhookDeliveryParam;

const listWebhookDeliveriesShape = ZListWebhookDeliveriesToolInput.shape as unknown as ZodRawShapeCompat;
const getWebhookDeliveryShape = ZGetWebhookDeliveryToolInput.shape as unknown as ZodRawShapeCompat;
const redeliverWebhookDeliveryShape = ZRedeliverWebhookDeliveryToolInput.shape as unknown as ZodRawShapeCompat;

export function registerWebhookDeliveryTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'list_webhook_deliveries',
    `List deliveries to the organization's webhook endpoints, newest first, filtered by webhookId, status (PENDING, SUCCESS, FAILED, GAVE_UP), eventType or a from/to time range. Deliveries are kept for 30 days. Pass nextCursor back as cursor for the next page; ${ORG_ADMIN_RULE}.`,
    listWebhookDeliveriesShape,
    READ_ONLY,
    async (args) => {
      const query = ZListWebhookDeliveriesToolInput.parse(args);
      const result = await apiClient.listWebhookDeliveries(query);
      return jsonContent(result);
    }
  );

  server.tool(
    'get_webhook_delivery',
    `Get one webhook delivery by id (from list_webhook_deliveries) with the headers sent, the start of the receiver's response and the event payload. Signing secrets are never returned; ${ORG_ADMIN_RULE}.`,
    getWebhookDeliveryShape,
    READ_ONLY,
    async (args) => {
      const params = ZGetWebhookDeliveryToolInput.parse(args);
      const result = await apiClient.getWebhookDelivery(params.deliveryId);
      return jsonContent(result);
    }
  );

  server.tool(
    'redeliver_webhook_delivery',
    `Queue another attempt for a webhook delivery, including one with status GAVE_UP. The event id is unchanged so receivers can dedupe. Fails with 409 while the webhook is disabled; ${ORG_ADMIN_RULE}.`,
    redeliverWebhookDeliveryShape,
    WRITE,
    async (args) => {
      const params = ZRedeliverWebhookDeliveryToolInput.parse(args);
      const result = await apiClient.redeliverWebhookDelivery(params.deliveryId);
      return jsonContent(result);
    }
  );
}

function jsonContent(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data)
      }
    ]
  };
}

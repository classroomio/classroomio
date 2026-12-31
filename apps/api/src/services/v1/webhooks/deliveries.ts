import {
  getOrgWebhookDeliveryRecord,
  listOrgWebhookDeliveries,
  requeueOrgWebhookDelivery
} from '@cio/db/queries/webhook';
import { enqueueWebhookDelivery } from '@cio/jobs';
import type {
  TPublicApiWebhookDeliveriesQuery,
  TPublicApiWebhookDeliveryParam
} from '@cio/utils/validation/public-api';

import { assertWebhooksAllowed, toDeliveryDetail, toDeliverySummary } from '@api/services/webhook/webhook';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertOrgAdmin } from '../shared';

async function assertDeliveryLogAccess(orgId: string, actorId: string | null) {
  await assertOrgAdmin(orgId, actorId);
  await assertWebhooksAllowed(orgId);
}

function parseCursor(cursor: string | undefined) {
  if (!cursor) return undefined;

  const separatorIndex = cursor.lastIndexOf('|');

  return { createdAt: cursor.slice(0, separatorIndex), id: cursor.slice(separatorIndex + 1) };
}

/**
 * One page of the organization's webhook deliveries, newest first. Throws 403 for non-admin key creators
 * and plans without webhooks.
 */
export async function listWebhookDeliveriesPublicService(
  orgId: string,
  actorId: string | null,
  query: TPublicApiWebhookDeliveriesQuery
) {
  await assertDeliveryLogAccess(orgId, actorId);

  const rows = await listOrgWebhookDeliveries(orgId, {
    webhookId: query.webhookId,
    status: query.status,
    eventType: query.eventType,
    from: query.from,
    to: query.to,
    cursor: parseCursor(query.cursor),
    limit: query.limit
  });
  const pageRows = rows.slice(0, query.limit);
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    rows.length > query.limit && lastRow ? `${lastRow.delivery.createdAt}|${lastRow.delivery.id}` : null;

  return { items: pageRows.map(toDeliverySummary), nextCursor };
}

async function loadDeliveryOrThrow(orgId: string, deliveryId: string) {
  const record = await getOrgWebhookDeliveryRecord(orgId, deliveryId);

  if (!record) {
    throw new AppError('Delivery not found', ErrorCodes.WEBHOOK_DELIVERY_NOT_FOUND, 404);
  }

  return record;
}

export async function getWebhookDeliveryPublicService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiWebhookDeliveryParam
) {
  await assertDeliveryLogAccess(orgId, actorId);
  const record = await loadDeliveryOrThrow(orgId, params.deliveryId);

  return toDeliveryDetail(record, record.endpoint);
}

/**
 * Queues another attempt for any delivery, including one that gave up. The event id is unchanged so receivers can dedupe.
 * Throws 409 while the endpoint is disabled or the delivery is still pending.
 */
export async function redeliverWebhookDeliveryPublicService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiWebhookDeliveryParam
) {
  await assertDeliveryLogAccess(orgId, actorId);
  const current = await loadDeliveryOrThrow(orgId, params.deliveryId);

  if (!current.endpoint.isActive) {
    throw new AppError('Enable the webhook before redelivering events', ErrorCodes.WEBHOOK_ENDPOINT_DISABLED, 409);
  }

  if (current.delivery.status === 'PENDING') {
    throw new AppError('This delivery is already queued or being sent', ErrorCodes.WEBHOOK_DELIVERY_IN_PROGRESS, 409);
  }

  const requeued = await requeueOrgWebhookDelivery(orgId, params.deliveryId);

  if (!requeued) {
    throw new AppError('Delivery not found', ErrorCodes.WEBHOOK_DELIVERY_NOT_FOUND, 404);
  }

  await enqueueWebhookDelivery({ webhookId: requeued.webhookId });

  const record = await loadDeliveryOrThrow(orgId, params.deliveryId);

  return toDeliverySummary(record);
}

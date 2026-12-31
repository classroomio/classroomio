import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.PRIVATE_SERVER_KEY = 'unit-test-server-key';
  process.env.PUBLIC_IS_SELFHOSTED = 'false';
});

import { encryptWebhookSecret } from '@cio/core/services/webhook/secret';

const queries = vi.hoisted(() => ({
  listOrgWebhookDeliveries: vi.fn(),
  getOrgWebhookDeliveryRecord: vi.fn(),
  requeueOrgWebhookDelivery: vi.fn()
}));
const jobs = vi.hoisted(() => ({ enqueueWebhookDelivery: vi.fn() }));
const guards = vi.hoisted(() => ({ assertOrgAdmin: vi.fn(), assertWebhooksAllowed: vi.fn() }));

vi.mock('@cio/db/queries/webhook', () => queries);
vi.mock('@cio/jobs', () => jobs);
vi.mock('@api/services/v1/shared', () => ({ assertOrgAdmin: guards.assertOrgAdmin }));
vi.mock('@api/services/webhook/webhook', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/services/webhook/webhook')>()),
  assertWebhooksAllowed: guards.assertWebhooksAllowed
}));

const { getWebhookDeliveryPublicService, listWebhookDeliveriesPublicService, redeliverWebhookDeliveryPublicService } =
  await import('@api/services/v1/webhooks/deliveries');
const { ZPublicApiWebhookDeliveriesQuery, ZPublicApiWebhookDeliveryDetailResponse } = await import(
  '@cio/utils/validation/public-api'
);

const ORG_ID = '00000000-0000-4000-8000-000000000001';
const ACTOR_ID = '00000000-0000-4000-8000-000000000002';
const WEBHOOK_ID = '00000000-0000-4000-8000-000000000003';
const SIGNING_SECRET = 'whsec_public_delivery_secret_1234567890';

function buildRecord(id: string, status: 'SUCCESS' | 'FAILED' | 'GAVE_UP' | 'PENDING', isActive = true) {
  return {
    delivery: {
      id,
      webhookId: WEBHOOK_ID,
      eventId: 'evt_1',
      attempt: 6,
      status,
      isTest: false,
      nextAttemptAt: null,
      requestHeaders: { 'X-Cio-Signature-256': 'sha256=abc' },
      responseStatus: 500,
      responseBody: `{"echo":"${SIGNING_SECRET}"}`,
      errorMessage: 'Endpoint responded with HTTP 500',
      durationMs: 90,
      deliveredAt: null,
      createdAt: `2026-12-01 10:00:0${id.slice(-1)}.123456+00`
    },
    event: {
      id: 'evt_1',
      organizationId: ORG_ID,
      eventType: 'course.completed',
      payload: { id: 'evt_1', type: 'course.completed' },
      createdAt: '2026-12-01T10:00:00.000Z'
    },
    endpoint: { id: WEBHOOK_ID, isActive, secretCiphertext: encryptWebhookSecret(SIGNING_SECRET) }
  };
}

describe('public webhook delivery log', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('access', () => {
    it('rejects a key whose creator is not an org admin', async () => {
      guards.assertOrgAdmin.mockRejectedValue(Object.assign(new Error('no'), { statusCode: 403 }));

      await expect(listWebhookDeliveriesPublicService(ORG_ID, ACTOR_ID, { limit: 20 })).rejects.toMatchObject({
        statusCode: 403
      });
      expect(queries.listOrgWebhookDeliveries).not.toHaveBeenCalled();
    });

    it('keeps the webhook plan gate', async () => {
      guards.assertWebhooksAllowed.mockRejectedValue(Object.assign(new Error('plan'), { code: 'UPGRADE_REQUIRED' }));

      await expect(getWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, { deliveryId: 'whd_1' })).rejects.toMatchObject({
        code: 'UPGRADE_REQUIRED'
      });
      expect(queries.getOrgWebhookDeliveryRecord).not.toHaveBeenCalled();
    });
  });

  describe('listWebhookDeliveriesPublicService', () => {
    it('scopes the query to the caller org, forwards filters and returns a cursor for the next page', async () => {
      queries.listOrgWebhookDeliveries.mockResolvedValue([
        buildRecord('whd_3', 'FAILED'),
        buildRecord('whd_2', 'FAILED'),
        buildRecord('whd_1', 'FAILED')
      ]);

      const result = await listWebhookDeliveriesPublicService(
        ORG_ID,
        ACTOR_ID,
        ZPublicApiWebhookDeliveriesQuery.parse({
          status: 'FAILED',
          eventType: 'course.completed',
          from: '2026-12-01T00:00:00Z',
          to: '2026-12-02T00:00:00Z',
          limit: '2'
        })
      );

      expect(queries.listOrgWebhookDeliveries).toHaveBeenCalledWith(ORG_ID, {
        webhookId: undefined,
        status: 'FAILED',
        eventType: 'course.completed',
        from: '2026-12-01T00:00:00Z',
        to: '2026-12-02T00:00:00Z',
        cursor: undefined,
        limit: 2
      });
      expect(result.items.map((item) => item.id)).toEqual(['whd_3', 'whd_2']);
      expect(result.nextCursor).toBe('2026-12-01 10:00:02.123456+00|whd_2');
      expect(JSON.stringify(result)).not.toContain('Ciphertext');
      expect(JSON.stringify(result)).not.toContain(SIGNING_SECRET);
    });

    it('passes a previous nextCursor back as a keyset position and ends on the last page', async () => {
      queries.listOrgWebhookDeliveries.mockResolvedValue([buildRecord('whd_1', 'GAVE_UP')]);

      const result = await listWebhookDeliveriesPublicService(
        ORG_ID,
        ACTOR_ID,
        ZPublicApiWebhookDeliveriesQuery.parse({ cursor: '2026-12-01 10:00:02.123456+00|whd_2' })
      );

      expect(queries.listOrgWebhookDeliveries).toHaveBeenCalledWith(
        ORG_ID,
        expect.objectContaining({ cursor: { createdAt: '2026-12-01 10:00:02.123456+00', id: 'whd_2' } })
      );
      expect(result.nextCursor).toBeNull();
    });

    it('keeps microsecond precision in the date filters', async () => {
      queries.listOrgWebhookDeliveries.mockResolvedValue([]);

      await listWebhookDeliveriesPublicService(
        ORG_ID,
        ACTOR_ID,
        ZPublicApiWebhookDeliveriesQuery.parse({ to: '2026-12-01T10:00:02.123456Z' })
      );

      expect(queries.listOrgWebhookDeliveries).toHaveBeenCalledWith(
        ORG_ID,
        expect.objectContaining({ to: '2026-12-01T10:00:02.123456Z' })
      );
    });

    it('rejects a cursor with an impossible date', () => {
      expect(ZPublicApiWebhookDeliveriesQuery.safeParse({ cursor: '2026-99-01 10:00:00+00|whd_1' }).success).toBe(
        false
      );
      expect(ZPublicApiWebhookDeliveriesQuery.safeParse({ cursor: '2026-02-31 10:00:00+00|whd_1' }).success).toBe(
        false
      );
    });

    it('rejects a malformed cursor', () => {
      expect(ZPublicApiWebhookDeliveriesQuery.safeParse({ cursor: "x'; drop table" }).success).toBe(false);
    });
  });

  describe('getWebhookDeliveryPublicService', () => {
    it('returns 404 for a delivery of another organization', async () => {
      queries.getOrgWebhookDeliveryRecord.mockResolvedValue(null);

      await expect(
        getWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, { deliveryId: 'whd_other' })
      ).rejects.toMatchObject({ statusCode: 404, code: 'WEBHOOK_DELIVERY_NOT_FOUND' });
      expect(queries.getOrgWebhookDeliveryRecord).toHaveBeenCalledWith(ORG_ID, 'whd_other');
    });

    it('masks a signing secret the receiver echoed back JSON-escaped', async () => {
      const secret = 'we"ird/secret\\value_1234567890abcdef';
      const record = buildRecord('whd_1', 'GAVE_UP');
      record.delivery.responseBody = JSON.stringify({ echo: secret });
      record.endpoint.secretCiphertext = encryptWebhookSecret(secret);
      queries.getOrgWebhookDeliveryRecord.mockResolvedValue(record);

      const detail = await getWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, { deliveryId: 'whd_1' });

      expect(detail.responseBody).not.toContain('ird');
      expect(detail.responseBody).toContain('[redacted]');
    });

    it('masks the signing secret in the response body and returns a schema-valid detail', async () => {
      const record = buildRecord('whd_1', 'GAVE_UP');
      queries.getOrgWebhookDeliveryRecord.mockResolvedValue(record);

      const detail = await getWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, {
        deliveryId: 'whd_1'
      });
      const serialized = JSON.stringify(detail);

      expect(serialized).not.toContain(SIGNING_SECRET);
      expect(serialized).not.toContain(record.endpoint.secretCiphertext);
      expect(detail.responseBody).toContain('[redacted]');
      expect(ZPublicApiWebhookDeliveryDetailResponse.safeParse(detail).success).toBe(true);
    });
  });

  describe('redeliverWebhookDeliveryPublicService', () => {
    it('requeues a delivery that gave up and wakes the worker', async () => {
      const gaveUp = buildRecord('whd_1', 'GAVE_UP');
      const queued = { ...gaveUp, delivery: { ...gaveUp.delivery, status: 'PENDING', attempt: 0 } };
      queries.getOrgWebhookDeliveryRecord.mockResolvedValueOnce(gaveUp).mockResolvedValueOnce(queued);
      queries.requeueOrgWebhookDelivery.mockResolvedValue(queued.delivery);

      const result = await redeliverWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, {
        deliveryId: 'whd_1'
      });

      expect(queries.requeueOrgWebhookDelivery).toHaveBeenCalledWith(ORG_ID, 'whd_1');
      expect(jobs.enqueueWebhookDelivery).toHaveBeenCalledWith({ webhookId: WEBHOOK_ID });
      expect(result).toMatchObject({ id: 'whd_1', status: 'PENDING', attempt: 0, eventId: 'evt_1' });
      expect(JSON.stringify(result)).not.toContain(SIGNING_SECRET);
    });

    it("returns 404 and queues nothing for another organization's delivery", async () => {
      queries.getOrgWebhookDeliveryRecord.mockResolvedValue(null);

      await expect(
        redeliverWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, { deliveryId: 'whd_other' })
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(queries.requeueOrgWebhookDelivery).not.toHaveBeenCalled();
      expect(jobs.enqueueWebhookDelivery).not.toHaveBeenCalled();
    });

    it('returns 404 when the org-scoped requeue matches nothing', async () => {
      queries.getOrgWebhookDeliveryRecord.mockResolvedValue(buildRecord('whd_1', 'FAILED'));
      queries.requeueOrgWebhookDelivery.mockResolvedValue(null);

      await expect(
        redeliverWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, { deliveryId: 'whd_1' })
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(jobs.enqueueWebhookDelivery).not.toHaveBeenCalled();
    });

    it('refuses a delivery that is still pending so an attempt in flight cannot overwrite the reset', async () => {
      queries.getOrgWebhookDeliveryRecord.mockResolvedValue(buildRecord('whd_1', 'PENDING'));

      await expect(
        redeliverWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, { deliveryId: 'whd_1' })
      ).rejects.toMatchObject({ statusCode: 409, code: 'WEBHOOK_DELIVERY_IN_PROGRESS' });
      expect(queries.requeueOrgWebhookDelivery).not.toHaveBeenCalled();
    });

    it('refuses while the endpoint is disabled', async () => {
      queries.getOrgWebhookDeliveryRecord.mockResolvedValue(buildRecord('whd_1', 'GAVE_UP', false));

      await expect(
        redeliverWebhookDeliveryPublicService(ORG_ID, ACTOR_ID, { deliveryId: 'whd_1' })
      ).rejects.toMatchObject({ statusCode: 409, code: 'WEBHOOK_ENDPOINT_DISABLED' });
      expect(queries.requeueOrgWebhookDelivery).not.toHaveBeenCalled();
    });
  });
});

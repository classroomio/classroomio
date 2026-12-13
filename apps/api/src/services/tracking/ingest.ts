import { insertPageEvents, selectTrackableScopes } from '@cio/db/queries/tracking';
import type { TIngestBatch, TTrackEvent } from '@cio/utils/validation/dash';

type EnrichmentContext = {
  country: string | null;
  userAgent: string | null;
  userId: string | null;
};

function deriveDeviceType(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const ua = userAgent.toLowerCase();
  if (/tablet|ipad/.test(ua)) return 'tablet';
  if (/mobi|android|iphone|ipod/.test(ua)) return 'mobile';
  if (/bot|crawler|spider|crawling/.test(ua)) return 'bot';
  return 'desktop';
}

function clampCountry(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toUpperCase();
  if (trimmed.length !== 2) return null;
  return trimmed;
}

export async function ingestEventBatch(batch: TIngestBatch, ctx: EnrichmentContext) {
  const occurredAt = new Date().toISOString();
  const country = clampCountry(ctx.country);
  const deviceType = deriveDeviceType(ctx.userAgent);

  const orgIds = [...new Set(batch.events.map((event) => event.orgId).filter((id): id is string => !!id))];
  const courseIds = [...new Set(batch.events.map((event) => event.courseId).filter((id): id is string => !!id))];
  const scopes = await selectTrackableScopes(orgIds, courseIds);

  const trackableEvents = batch.events.filter((event) => {
    if (event.orgId && !scopes.orgIds.has(event.orgId)) return false;
    if (!event.courseId) return true;

    return !!event.orgId && scopes.courseOrgIds.get(event.courseId) === event.orgId;
  });

  const rows = trackableEvents.map((event: TTrackEvent) => ({
    occurredAt,
    sessionId: batch.sessionId,
    eventType: event.eventType,
    orgId: event.orgId ?? null,
    userId: ctx.userId,
    courseId: event.courseId ?? null,
    path: event.path ?? null,
    referrerHost: event.referrerHost ?? null,
    utmSource: event.utmSource ?? null,
    utmMedium: event.utmMedium ?? null,
    utmCampaign: event.utmCampaign ?? null,
    country,
    deviceType,
    locale: event.locale ?? null,
    props: (event.props ?? {}) as Record<string, unknown>
  }));

  const inserted = await insertPageEvents(rows);
  return { inserted };
}

import type { SiteViewTracking } from './types';

const TRACK_PATH = '/proxy/dash/track';
const SESSION_COOKIE = 'cio_aid';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 90;
const EVENT_TYPES = { landing: 'landing_view', course: 'course_page_view' } as const;

function readCookie(name: string): string | null {
  const entry = document.cookie.split('; ').find((row) => row.startsWith(name + '='));

  return entry ? decodeURIComponent(entry.split('=').slice(1).join('=')) : null;
}

function ensureSessionId(): string {
  const existing = readCookie(SESSION_COOKIE);

  if (existing) return existing;

  const sessionId = crypto.randomUUID();
  const secure = location.protocol === 'https:' ? '; Secure' : '';

  document.cookie = `${SESSION_COOKIE}=${sessionId}; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;

  return sessionId;
}

function isDoNotTrack(): boolean {
  const nav = navigator as Navigator & { msDoNotTrack?: string };
  const value = nav.doNotTrack ?? nav.msDoNotTrack;

  return value === '1' || value === 'yes';
}

/**
 * Reports one page view to the platform's analytics endpoint with the same event shape the dashboard's org-site layout
 * sends. Sites HTML is cached and shared, so the anonymous session cookie the dashboard sets on its own responses is
 * minted here when it is missing. Honours Do Not Track and never throws.
 */
export function trackSitePageView(organizationId: string, tracking: SiteViewTracking): void {
  if (isDoNotTrack()) return;

  try {
    const params = new URL(location.href).searchParams;
    const referrerHost = document.referrer ? new URL(document.referrer).host : undefined;
    const body = JSON.stringify({
      sessionId: ensureSessionId(),
      events: [
        {
          eventType: EVENT_TYPES[tracking.kind],
          occurredAt: new Date().toISOString(),
          orgId: organizationId,
          courseId: tracking.courseId,
          path: location.pathname,
          referrerHost,
          locale: navigator.language,
          utmSource: params.get('utm_source') ?? undefined,
          utmMedium: params.get('utm_medium') ?? undefined,
          utmCampaign: params.get('utm_campaign') ?? undefined
        }
      ]
    });

    void fetch(TRACK_PATH, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      credentials: 'same-origin'
    }).catch(() => undefined);
  } catch {
    return;
  }
}

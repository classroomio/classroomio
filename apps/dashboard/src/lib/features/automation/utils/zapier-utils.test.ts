import { ZAPIER_TEMPLATE_IDS } from '@cio/utils/constants/zapier';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ZapierConnection } from './types';

const envMock = vi.hoisted(() => ({
  PUBLIC_ZAPIER_EMBED_CLIENT_ID: 'zapier-client-id'
}));

vi.mock('$env/dynamic/public', () => ({ env: envMock }));

const {
  formatZapierDate,
  getZapierAccess,
  getZapierEmbedClientId,
  getZapierFailingTriggers,
  getZapierMonogramTextColor,
  getZapierSignUp,
  ZAPIER_EMBED_TEMPLATES,
  ZAPIER_URLS
} = await import('./zapier-utils');

beforeEach(() => {
  envMock.PUBLIC_ZAPIER_EMBED_CLIENT_ID = 'zapier-client-id';
});

describe('Zapier Workflow Element', () => {
  it('splits the admin name at the first space for quick account creation', () => {
    expect(getZapierSignUp({ fullname: '  Ada  King Lovelace ', email: ' ada@example.org ' })).toEqual({
      email: 'ada@example.org',
      firstName: 'Ada',
      lastName: 'King Lovelace'
    });
  });

  it('uses ClassroomIO as the last name of a one-word name so Zapier still offers quick account creation', () => {
    expect(getZapierSignUp({ fullname: 'Ada', email: 'ada@example.org' })).toEqual({
      email: 'ada@example.org',
      firstName: 'Ada',
      lastName: 'ClassroomIO'
    });
    expect(getZapierSignUp({ fullname: ' ada.lovelace ', email: 'ada.lovelace@example.org' })).toEqual({
      email: 'ada.lovelace@example.org',
      firstName: 'ada.lovelace',
      lastName: 'ClassroomIO'
    });
  });

  it('leaves the name empty when the profile has none', () => {
    expect(getZapierSignUp({ fullname: null, email: null })).toEqual({ email: '', firstName: '', lastName: '' });
    expect(getZapierSignUp({ fullname: '   ', email: 'ada@example.org' })).toEqual({
      email: 'ada@example.org',
      firstName: '',
      lastName: ''
    });
  });

  it('reads the embed client id', () => {
    expect(getZapierEmbedClientId()).toBe('zapier-client-id');

    envMock.PUBLIC_ZAPIER_EMBED_CLIENT_ID = '  zapier-client-id  ';
    expect(getZapierEmbedClientId()).toBe('zapier-client-id');
  });

  it('treats a missing or blank client id as not configured', () => {
    envMock.PUBLIC_ZAPIER_EMBED_CLIENT_ID = '   ';
    expect(getZapierEmbedClientId()).toBe('');

    envMock.PUBLIC_ZAPIER_EMBED_CLIENT_ID = undefined as unknown as string;
    expect(getZapierEmbedClientId()).toBe('');
  });

  it('passes every template to the Workflow Element', () => {
    const ids = Object.values(ZAPIER_TEMPLATE_IDS);

    expect(ZAPIER_EMBED_TEMPLATES.ids.split(',')).toEqual(ids);
    expect(ZAPIER_EMBED_TEMPLATES.limit).toBe(ids.length);
  });
});

describe('Zapier URLs', () => {
  it('links the public listing and the plain Zap editor', () => {
    expect(ZAPIER_URLS.listing).toBe('https://zapier.com/apps/classroomio/integrations');
    expect(ZAPIER_URLS.editor).toBe('https://zapier.com/app/editor');
  });
});

describe('Zapier overview helpers', () => {
  it('finds triggers with failed deliveries in the last 24 hours', () => {
    const trigger = (id: string, failedDeliveryCount: number, isActive = true) => ({
      id,
      failedDeliveryCount,
      isActive,
      lastDeliveryStatus: failedDeliveryCount > 0 ? 'FAILED' : 'SUCCESS',
      lastDeliveryAt: '2026-11-09T08:00:00Z'
    });
    const connections = [
      {
        triggers: [
          trigger('failed-recent', 2),
          trigger('gave-up-recent', 1),
          trigger('failed-but-disabled', 3, false),
          trigger('delivered', 0),
          trigger('never', 0)
        ]
      }
    ] as unknown as ZapierConnection[];

    expect(getZapierFailingTriggers(connections).map((failing) => failing.id)).toEqual([
      'failed-recent',
      'gave-up-recent',
      'failed-but-disabled'
    ]);
  });

  it('reads access from the granted scopes', () => {
    expect(getZapierAccess(['audience:read', 'audience:write'])).toBe('read_write');
    expect(getZapierAccess(['audience:read'])).toBe('read_only');
    expect(getZapierAccess(['audience:read', 'webhook:subscription:read', 'webhook:subscription:write'])).toBe(
      'read_only'
    );
  });

  it('picks readable monogram text for light and dark backgrounds', () => {
    expect(getZapierMonogramTextColor('#4A154B')).toBe('#ffffff');
    expect(getZapierMonogramTextColor('#FFE01B')).toBe('#111827');
  });

  it('formats dates', () => {
    expect(formatZapierDate(null)).toBeNull();
    expect(formatZapierDate('2026-11-09T12:00:00.000Z', 'en-US')).toBe('Nov 9, 2026');
    expect(formatZapierDate('2026-11-09T12:00:00.000Z', 'fr')).toBe('9 nov. 2026');
  });
});

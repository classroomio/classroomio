import { describe, expect, it } from 'vitest';

import {
  SITE_ASSISTANT_TOOLS,
  isSiteAssistantWriteTool,
  parseSiteAssistantError,
  siteAssistantToolLabelKey
} from './assistant';
import en from '../../../utils/translations/en.json';

function translationAt(path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], en);
}

describe('site assistant tools', () => {
  it('has a pending, done and failed label for every tool and for unknown tools', () => {
    const names = [...SITE_ASSISTANT_TOOLS, 'not_a_site_tool'];

    for (const name of names) {
      for (const state of ['pending', 'done', 'failed'] as const) {
        expect(typeof translationAt(siteAssistantToolLabelKey(name, state)), `${name}.${state}`).toBe('string');
      }
    }
  });

  it('reloads the editor only after tools that change the working copy', () => {
    expect(isSiteAssistantWriteTool('insert_site_blocks')).toBe(true);
    expect(isSiteAssistantWriteTool('set_site_chrome')).toBe(true);
    expect(isSiteAssistantWriteTool('get_site_page')).toBe(false);
    expect(isSiteAssistantWriteTool('get_site_checks')).toBe(false);
  });
});

describe('parseSiteAssistantError', () => {
  it('reads the error code from the API error body', () => {
    const body = JSON.stringify({ success: false, error: 'Token limit reached', code: 'TOKEN_LIMIT_REACHED' });

    expect(parseSiteAssistantError(body)).toEqual({ kind: 'exhausted', message: 'Token limit reached' });
  });

  it('asks for an upgrade when the model needs a paid plan', () => {
    const body = JSON.stringify({ error: 'Upgrade required to use this AI model', code: 'UPGRADE_REQUIRED' });

    expect(parseSiteAssistantError(body).kind).toBe('upgrade');
  });

  it('keeps a plain message when the body is not JSON', () => {
    expect(parseSiteAssistantError('Failed to fetch')).toEqual({ kind: 'other', message: 'Failed to fetch' });
  });
});

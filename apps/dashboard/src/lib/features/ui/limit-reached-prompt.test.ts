// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/svelte/svelte5';
import { afterEach, describe, expect, it, vi } from 'vitest';

const stubs = vi.hoisted(() => ({
  passthrough: (anchor: unknown, props: { children?: (anchor: unknown) => void }) => props.children?.(anchor)
}));

vi.mock('@cio/ui/base/dialog', () => ({
  Root: stubs.passthrough,
  Content: stubs.passthrough,
  Header: stubs.passthrough,
  Title: stubs.passthrough,
  Description: stubs.passthrough,
  Footer: stubs.passthrough
}));
vi.mock('$features/settings/utils/billing-portal-utils', () => ({
  canPurchaseExtraStorage: () => false,
  startAddonCheckout: vi.fn()
}));
vi.mock('$lib/utils/services/posthog', () => ({ capturePosthogEvent: vi.fn() }));
vi.mock('$lib/utils/store/upgrade-modal', () => ({ openUpgradeModal: vi.fn() }));
vi.mock('$lib/utils/functions/translations', async () => {
  const { readable } = await import('svelte/store');

  return { t: readable((key: string) => key) };
});
vi.mock('$lib/utils/store/org', async () => {
  const { writable } = await import('svelte/store');

  return {
    currentOrg: writable({ id: 'org-1' }),
    currentOrgPath: writable('/org/leaves'),
    currentOrgPlan: writable({ planName: 'GROWTH' }),
    isOrgAdmin: writable(true),
    isSecondaryOrganization: writable(false)
  };
});

import type { Writable } from 'svelte/store';
import { isOrgAdmin } from '$lib/utils/store/org';
import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
import LimitReachedPrompt from './limit-reached-prompt.svelte';

function buyMoreLink(viewer: { isAdmin: boolean }, resource: 'aiTokens' | 'lessonVideos') {
  (isOrgAdmin as unknown as Writable<boolean>).set(viewer.isAdmin);
  openLimitReachedPrompt(resource);
  const { queryByText } = render(LimitReachedPrompt);

  return queryByText('ai_assistant.tokens_exhausted_buy_more')?.closest('a')?.getAttribute('href');
}

describe('the limit-reached prompt', () => {
  afterEach(cleanup);

  it('links an admin who is out of AI credits to buying more', () => {
    expect(buyMoreLink({ isAdmin: true }, 'aiTokens')).toBe('/org/leaves/settings/ai-credits#buy-tokens');
  });

  it('offers it to nobody who may not buy, and for no other limit', () => {
    expect(buyMoreLink({ isAdmin: false }, 'aiTokens')).toBeUndefined();
    cleanup();
    expect(buyMoreLink({ isAdmin: true }, 'lessonVideos')).toBeUndefined();
  });
});

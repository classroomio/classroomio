import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';

const modeMock = vi.hoisted(() => ({ current: 'light' as 'light' | 'dark' | undefined }));

vi.mock('$env/dynamic/public', () => ({ env: {} }));
vi.mock('@cio/ui/base/dark-mode', () => ({ mode: modeMock }));
vi.mock('$lib/utils/functions/translations', async () => {
  const { readable } = await import('svelte/store');

  return { t: readable((key: string) => key) };
});

const { default: ZapierWorkflowEmbed } = await import('./zapier-workflow-embed.svelte');
const { ZAPIER_EMBED_TEMPLATES } = await import('../utils/zapier-utils');

const signUp = { email: 'ada@example.org', firstName: 'Ada', lastName: 'Lovelace' };
const fallback = createRawSnippet(() => ({ render: () => '<p data-testid="embed-fallback">fallback</p>' }));
const props = { clientId: 'zapier-client-id', signUp, fallback };

describe('ZapierWorkflowEmbed', () => {
  it("shows a placeholder until Zapier's script has loaded, and not the fallback", () => {
    const { body } = render(ZapierWorkflowEmbed, { props });

    expect(body).toContain('data-testid="zapier-workflow-embed-loading"');
    expect(body).not.toContain('embed-fallback');
  });

  it('renders the Workflow Element with the client id and every published template', () => {
    const { body } = render(ZapierWorkflowEmbed, { props });

    expect(body).toContain('<zapier-workflow');
    expect(body).toContain('client-id="zapier-client-id"');
    expect(body).toContain(`template-ids="${ZAPIER_EMBED_TEMPLATES.ids}"`);
    expect(body).toContain(`template-limit="${ZAPIER_EMBED_TEMPLATES.limit}"`);
    expect(body).toContain('manage-zaps-display="show"');
    expect(body).toContain('guess-zap-display="show"');
    expect(body).toContain('template-cta-display="show"');
    expect(body).toContain('theme="light"');
  });

  it('follows the dashboard dark mode', () => {
    modeMock.current = 'dark';

    const { body } = render(ZapierWorkflowEmbed, { props });

    expect(body).toContain('theme="dark"');
    modeMock.current = 'light';
  });

  it('passes the admin to Zapier for quick account creation', () => {
    const { body } = render(ZapierWorkflowEmbed, { props });

    expect(body).toContain('sign-up-email="ada@example.org"');
    expect(body).toContain('sign-up-first-name="Ada"');
    expect(body).toContain('sign-up-last-name="Lovelace"');
  });
});

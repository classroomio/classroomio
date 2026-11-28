import { describe, expect, it } from 'vitest';
import { getPluginSubdomainLabel } from '@cio/utils/validation/plugin';
import { resolvePluginFrameSecurity } from './frame-security';

describe('resolvePluginFrameSecurity', () => {
  it('allows the configured plugin asset origin for verified first-party plugins', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'com.classroomio.code-runner',
      srcUrl: 'https://plugins.example.com/com.classroomio.code-runner/1.0.0/digest/question.html',
      configuredPluginAssetOrigin: 'https://plugins.example.com',
      isSelfHosted: true
    });

    expect(security).toEqual({
      allowSameOrigin: true,
      sandbox: 'allow-scripts allow-forms allow-same-origin',
      targetOrigin: 'https://plugins.example.com'
    });
  });

  it('uses the ClassroomIO plugin origin for SaaS deployments on verified first-party plugins', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'com.classroomio.code-runner',
      srcUrl: 'https://plugins.classroomio.com/com.classroomio.code-runner/1.0.0/digest/question.html',
      isSelfHosted: false
    });

    expect(security.allowSameOrigin).toBe(true);
    expect(security.targetOrigin).toBe('https://plugins.classroomio.com');
  });

  it('keeps third-party plugins opaque on a shared plugin asset origin', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'io.acme.analytics',
      srcUrl: 'https://plugins.classroomio.com/io.acme.analytics/1.0.0/digest/widget.html',
      isSelfHosted: false
    });

    expect(security).toEqual({
      allowSameOrigin: false,
      sandbox: 'allow-scripts allow-forms',
      targetOrigin: '*'
    });
  });

  it('grants allow-same-origin to third-party plugins on their own isolated subdomain', () => {
    const label = getPluginSubdomainLabel('io.acme.analytics');
    const security = resolvePluginFrameSecurity({
      pluginId: 'io.acme.analytics',
      srcUrl: `https://${label}.plugins.classroomio.com/io.acme.analytics/1.0.0/digest/widget.html`,
      configuredPluginAssetOrigin: 'https://plugins.classroomio.com',
      isSelfHosted: false
    });

    expect(security).toEqual({
      allowSameOrigin: true,
      sandbox: 'allow-scripts allow-forms allow-same-origin',
      targetOrigin: `https://${label}.plugins.classroomio.com`
    });
  });

  it('keeps a third-party plugin opaque on another plugin subdomain', () => {
    const otherLabel = getPluginSubdomainLabel('io.other.plugin');
    const security = resolvePluginFrameSecurity({
      pluginId: 'io.acme.analytics',
      srcUrl: `https://${otherLabel}.plugins.classroomio.com/io.acme.analytics/1.0.0/digest/widget.html`,
      configuredPluginAssetOrigin: 'https://plugins.classroomio.com',
      isSelfHosted: false
    });

    expect(security.allowSameOrigin).toBe(false);
  });

  it('keeps foreign plugin URLs opaque', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'com.classroomio.code-runner',
      srcUrl: 'https://untrusted.example.com/question.html',
      configuredPluginAssetOrigin: 'https://plugins.example.com',
      isSelfHosted: true
    });

    expect(security).toEqual({
      allowSameOrigin: false,
      sandbox: 'allow-scripts allow-forms',
      targetOrigin: '*'
    });
  });

  it('keeps srcdoc frames opaque even when srcUrl is trusted', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'com.classroomio.code-runner',
      srcUrl: 'https://plugins.example.com/question.html',
      srcDoc: '<!doctype html><title>Inline plugin</title>',
      configuredPluginAssetOrigin: 'https://plugins.example.com',
      isSelfHosted: true
    });

    expect(security.allowSameOrigin).toBe(false);
    expect(security.targetOrigin).toBe('*');
  });

  it('keeps self-hosted frames opaque without an explicit plugin origin', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'com.classroomio.code-runner',
      srcUrl: 'https://plugins.example.com/question.html',
      isSelfHosted: true
    });

    expect(security.allowSameOrigin).toBe(false);
  });

  it('rejects non-http plugin URLs', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'com.classroomio.code-runner',
      srcUrl: 'data:text/html,<title>Plugin</title>',
      configuredPluginAssetOrigin: 'data:text/html,plugin',
      isSelfHosted: true
    });

    expect(security.allowSameOrigin).toBe(false);
  });

  it('allows the local development API server origin when in dev mode', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'io.acme.local-dev',
      srcUrl: 'http://localhost:3002/plugins/assets/io.acme.local-dev/1.0.0/digest/question.html',
      isSelfHosted: false,
      serverOrigin: 'http://localhost:3002',
      isDev: true,
      currentOrigin: 'http://localhost:5173'
    });

    expect(security).toEqual({
      allowSameOrigin: true,
      sandbox: 'allow-scripts allow-forms allow-same-origin',
      targetOrigin: 'http://localhost:3002'
    });
  });

  it('never grants allow-same-origin when frame origin matches the host origin (sandbox escape guard)', () => {
    const security = resolvePluginFrameSecurity({
      pluginId: 'com.classroomio.code-runner',
      srcUrl: 'https://learn.company.com/plugins/question.html',
      configuredPluginAssetOrigin: 'https://learn.company.com',
      isSelfHosted: true,
      currentOrigin: 'https://learn.company.com'
    });

    expect(security).toEqual({
      allowSameOrigin: false,
      sandbox: 'allow-scripts allow-forms',
      targetOrigin: '*'
    });
  });
});

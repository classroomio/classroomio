import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildPluginCsp } from '@api/routes/plugins/assets';

describe('Plugin Manifest CSP Policy', () => {
  it('defaults to connect-src none when no domains are allowed', () => {
    const csp = buildPluginCsp();
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).toContain(
      "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com"
    );
    expect(csp).toContain(
      "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com"
    );
  });

  it('allows exact declared HTTPS origins and excludes undeclared ones', () => {
    const csp = buildPluginCsp({
      networkAccess: {
        allowedDomains: ['https://certificate-studio.services.classroomio.com']
      }
    });

    expect(csp).toContain("connect-src 'self' https://certificate-studio.services.classroomio.com");
    expect(csp).not.toContain('https://malicious.com');
  });

  it('allows dynamic code and declared runtime scripts for verified first-party plugins with allowUnsafeEval', () => {
    const csp = buildPluginCsp({
      id: 'com.classroomio.code-runner',
      runtime: {
        allowUnsafeEval: true
      },
      networkAccess: {
        allowedDomains: ['https://cdn.jsdelivr.net']
      }
    });

    expect(csp).toContain("script-src 'self' 'unsafe-eval' https://cdn.jsdelivr.net");
    expect(csp).toContain("connect-src 'self' https://cdn.jsdelivr.net");
  });

  it('denies unsafe-eval for third-party plugins even if allowUnsafeEval is true', () => {
    const csp = buildPluginCsp({
      id: 'io.acme.untrusted',
      runtime: {
        allowUnsafeEval: true
      },
      networkAccess: {
        allowedDomains: ['https://cdn.jsdelivr.net']
      }
    });

    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it('does not allow dynamic code for standard plugins without eval capability', () => {
    const csp = buildPluginCsp({
      networkAccess: {
        allowedDomains: ['https://api.example.com']
      }
    });

    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toContain("script-src 'self' https://api.example.com");
  });

  it('rejects wildcards, insecure http, paths, and credentials', () => {
    const csp = buildPluginCsp({
      networkAccess: {
        allowedDomains: [
          'https://*.services.classroomio.com',
          'http://insecure.services.classroomio.com',
          'https://certificate-studio.services.classroomio.com/api/v1',
          'https://user:pass@certificate-studio.services.classroomio.com',
          'javascript:alert(1)'
        ]
      }
    });

    expect(csp).toContain("connect-src 'none'");
  });

  it('allows exact localhost HTTP origins outside production', () => {
    vi.stubEnv('NODE_ENV', 'development');

    const csp = buildPluginCsp({
      networkAccess: {
        allowedDomains: ['http://localhost:4000']
      }
    });

    expect(csp).toContain("connect-src 'self' http://localhost:4000");
    vi.unstubAllEnvs();
  });

  it('rejects localhost HTTP origins in production', () => {
    vi.stubEnv('NODE_ENV', 'production');

    const csp = buildPluginCsp({
      networkAccess: {
        allowedDomains: ['http://localhost:4000']
      }
    });

    expect(csp).toContain("connect-src 'none'");
    vi.unstubAllEnvs();
  });

  it('serves assets for approved plugins matching digest', async () => {
    const db = await import('@cio/db/queries/plugin');
    const { pluginAssetsRouter } = await import('@api/routes/plugins/assets');
    const digest = 'sha256-7ed8d5a209603713494675cda2665c535551cf0638337fe0e9ed4bc68b63119a';
    const artifactRoot = await mkdtemp(path.join(tmpdir(), 'cio-plugin-assets-'));
    const artifactDirectory = path.join(artifactRoot, 'com.classroomio.announcement-banner', '1.0.0', digest);
    await mkdir(artifactDirectory, { recursive: true });
    await writeFile(path.join(artifactDirectory, 'settings.html'), '<!doctype html><title>Settings</title>');
    vi.stubEnv('PLUGIN_ARTIFACTS_PATH', artifactRoot);

    vi.spyOn(db, 'getPluginById').mockResolvedValue({
      id: 'com.classroomio.announcement-banner',
      status: 'approved'
    } as unknown as Awaited<ReturnType<typeof db.getPluginById>>);

    vi.spyOn(db, 'getPluginVersion').mockResolvedValue({
      id: 'version-1',
      pluginId: 'com.classroomio.announcement-banner',
      version: '1.0.0',
      manifest: { id: 'com.classroomio.announcement-banner' } as unknown as NonNullable<
        Awaited<ReturnType<typeof db.getPluginVersion>>
      >['manifest'],
      artifactDigest: digest,
      reviewStatus: 'approved',
      publishedAt: '2026-10-10',
      createdAt: '2026-10-10'
    } as unknown as Awaited<ReturnType<typeof db.getPluginVersion>>);

    try {
      const res = await pluginAssetsRouter.request(
        `/com.classroomio.announcement-banner/1.0.0/${digest}/settings.html`
      );

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
      expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
      const text = await res.text();
      expect(text).toContain('<!doctype html>');
    } finally {
      vi.unstubAllEnvs();
      await rm(artifactRoot, { recursive: true, force: true });
    }
  });

  it('serves WebAssembly assets with the required MIME type', async () => {
    const db = await import('@cio/db/queries/plugin');
    const { pluginAssetsRouter } = await import('@api/routes/plugins/assets');
    const digest = 'sha256-7ed8d5a209603713494675cda2665c535551cf0638337fe0e9ed4bc68b63119a';
    const artifactRoot = await mkdtemp(path.join(tmpdir(), 'cio-plugin-assets-'));
    const artifactDirectory = path.join(artifactRoot, 'com.classroomio.code-runner', '1.0.0', digest);
    await mkdir(artifactDirectory, { recursive: true });
    await writeFile(path.join(artifactDirectory, 'sql-wasm.wasm'), new Uint8Array([0, 97, 115, 109]));
    vi.stubEnv('PLUGIN_ARTIFACTS_PATH', artifactRoot);

    vi.spyOn(db, 'getPluginById').mockResolvedValue({
      id: 'com.classroomio.code-runner',
      status: 'approved'
    } as unknown as Awaited<ReturnType<typeof db.getPluginById>>);

    vi.spyOn(db, 'getPluginVersion').mockResolvedValue({
      id: 'version-1',
      pluginId: 'com.classroomio.code-runner',
      version: '1.0.0',
      manifest: { id: 'com.classroomio.code-runner' } as unknown as NonNullable<
        Awaited<ReturnType<typeof db.getPluginVersion>>
      >['manifest'],
      artifactDigest: digest,
      reviewStatus: 'approved',
      publishedAt: '2026-10-10',
      createdAt: '2026-10-10'
    } as unknown as Awaited<ReturnType<typeof db.getPluginVersion>>);

    try {
      const response = await pluginAssetsRouter.request(`/com.classroomio.code-runner/1.0.0/${digest}/sql-wasm.wasm`);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('application/wasm');
    } finally {
      vi.unstubAllEnvs();
      await rm(artifactRoot, { recursive: true, force: true });
    }
  });
});

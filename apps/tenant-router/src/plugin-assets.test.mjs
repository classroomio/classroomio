import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildEdgePluginCsp,
  getPluginSubdomainLabel,
  handlePluginAssetRequest,
  isPluginAssetHost,
  parsePluginAssetPath
} from './plugin-assets.ts';

function createMockBucket(objects) {
  return {
    async get(key) {
      const entry = objects.get(key);
      if (!entry) return null;

      return {
        key,
        size: Buffer.byteLength(entry.body),
        body: entry.body,
        async json() {
          return JSON.parse(entry.body);
        },
        writeHttpMetadata() {}
      };
    },
    async head(key) {
      const entry = objects.get(key);
      if (!entry) return null;

      return {
        key,
        size: Buffer.byteLength(entry.body),
        writeHttpMetadata() {}
      };
    }
  };
}

describe('tenant-router plugin asset serving & CSP', () => {
  const digest = `sha256-${'a'.repeat(64)}`;

  it('recognizes shared and subdomain plugin hosts', () => {
    assert.equal(isPluginAssetHost('plugins.classroomio.com', 'plugins.classroomio.com'), true);
    assert.equal(isPluginAssetHost('abc.plugins.classroomio.com', 'plugins.classroomio.com'), true);
    assert.equal(isPluginAssetHost('app.classroomio.com', 'plugins.classroomio.com'), false);
  });

  it('parses valid immutable asset paths and rejects traversal', () => {
    const parsed = parsePluginAssetPath(`/com.classroomio.code-runner/1.0.0/${digest}/dist/main.js`);
    assert.equal(parsed?.objectKey, `com.classroomio.code-runner/1.0.0/${digest}/dist/main.js`);
    assert.equal(parsePluginAssetPath(`/com.classroomio.code-runner/1.0.0/${digest}/../secret`), null);
    assert.equal(parsePluginAssetPath('/com.classroomio.code-runner/1.0.0/invalid-digest/main.js'), null);
  });

  it('serves approved assets with CSP and security headers on matching subdomain', async () => {
    const pluginId = 'com.classroomio.code-runner';
    const label = getPluginSubdomainLabel(pluginId);
    const objects = new Map([
      [
        `${pluginId}/1.0.0/${digest}/plugin.json`,
        {
          body: JSON.stringify({
            id: pluginId,
            networkAccess: { allowedDomains: ['https://cdn.jsdelivr.net'] },
            runtime: { allowUnsafeEval: true }
          })
        }
      ],
      [`${pluginId}/1.0.0/${digest}/question.html`, { body: '<!doctype html><title>Code Runner</title>' }]
    ]);

    const res = await handlePluginAssetRequest(
      new Request(`https://${label}.plugins.classroomio.com/${pluginId}/1.0.0/${digest}/question.html`, {
        headers: { host: `${label}.plugins.classroomio.com` }
      }),
      {
        PLUGIN_ASSET_HOST: 'plugins.classroomio.com',
        PLUGINS_BUCKET: createMockBucket(objects)
      }
    );

    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-security-policy') ?? '', /'unsafe-eval'/);
    assert.match(res.headers.get('content-security-policy') ?? '', /form-action 'none'/);
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  it('denies unsafe-eval in edge CSP for third-party plugins even if manifest requests it', () => {
    const csp = buildEdgePluginCsp(
      {
        id: 'io.acme.untrusted',
        runtime: { allowUnsafeEval: true },
        networkAccess: { allowedDomains: ['https://cdn.jsdelivr.net'] }
      },
      'io.acme.untrusted'
    );

    assert.equal(csp.includes("'unsafe-eval'"), false);
    assert.match(csp, /form-action 'none'/);
  });

  it('rejects requests when plugin subdomain does not match requested pluginId', async () => {
    const pluginId = 'io.acme.analytics';
    const wrongLabel = getPluginSubdomainLabel('io.other.plugin');
    const objects = new Map([[`${pluginId}/1.0.0/${digest}/widget.html`, { body: '<p>hi</p>' }]]);

    const res = await handlePluginAssetRequest(
      new Request(`https://${wrongLabel}.plugins.classroomio.com/${pluginId}/1.0.0/${digest}/widget.html`, {
        headers: { host: `${wrongLabel}.plugins.classroomio.com` }
      }),
      {
        PLUGIN_ASSET_HOST: 'plugins.classroomio.com',
        PLUGINS_BUCKET: createMockBucket(objects)
      }
    );

    assert.equal(res.status, 403);
  });
});

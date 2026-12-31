/** Run with: node --test .github/scripts/test-railway-preview-db.mjs */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ensureProxy, publicDatabaseUrl } from './railway-preview-db.mjs';

const input = { projectId: 'project', baseEnv: 'staging', envName: 'pr-one' };
const wait = async () => {};
const probe = async () => true;

function fakeRailway({ proxied = false, proxyWorks = true, staged = false } = {}) {
  let hasProxy = proxied;
  const created = [];

  const cli = (args) => {
    assert.equal(args[args.indexOf('--environment') + 1], 'pr-one');

    if (args[0] === 'tcp-proxy') {
      created.push(args);
      hasProxy = proxyWorks && !staged;
      assert.ok(args.includes('--json'));
      return JSON.stringify({ staged });
    }

    const lines = [
      'DATABASE_URL=postgresql://postgres:p%40ss=word@postgres.railway.internal:5432/railway',
      'DATABASE_PUBLIC_URL=postgresql://postgres:secret@staging.proxy.rlwy.net:1111/railway'
    ];
    if (hasProxy) lines.push('RAILWAY_TCP_PROXY_DOMAIN=preview.proxy.rlwy.net', 'RAILWAY_TCP_PROXY_PORT=2222');

    return lines.join('\n');
  };

  return { cli, created };
}

test('creates a proxy only when the preview has none', async () => {
  const without = fakeRailway();
  const result = await ensureProxy(input, { cli: without.cli, probe, wait });
  assert.deepEqual(result, { host: 'preview.proxy.rlwy.net', port: '2222', created: true });
  assert.equal(without.created.length, 1);

  const already = fakeRailway({ proxied: true });
  assert.equal((await ensureProxy(input, { cli: already.cli, probe, wait })).created, false);
  assert.equal(already.created.length, 0);
});

test('waits until the proxy answers, and fails when it never does', async () => {
  let attempts = 0;
  const slowProbe = async () => ++attempts === 3;
  await ensureProxy(input, { cli: fakeRailway().cli, probe: slowProbe, wait });
  assert.equal(attempts, 3);

  const missing = fakeRailway({ proxyWorks: false });
  await assert.rejects(ensureProxy(input, { cli: missing.cli, probe, wait }), /no public address/);
});

test('builds the URL from the preview proxy, not from the copied public URL', () => {
  const url = publicDatabaseUrl(input, fakeRailway({ proxied: true }).cli);
  assert.equal(new URL(url).host, 'preview.proxy.rlwy.net:2222');
  assert.equal(decodeURIComponent(new URL(url).password), 'p@ss=word');
  assert.throws(() => publicDatabaseUrl(input, fakeRailway().cli), /no TCP proxy/);
});

test('refuses the base environment', async () => {
  const railway = fakeRailway();
  const staging = { ...input, envName: 'staging' };

  await assert.rejects(ensureProxy(staging, { cli: railway.cli, probe, wait }), /Refusing/);
  assert.throws(() => publicDatabaseUrl(staging, railway.cli), /Refusing/);
  assert.equal(railway.created.length, 0);
});

test('names unapplied Railway changes as the cause instead of waiting', async () => {
  const railway = fakeRailway({ staged: true });

  await assert.rejects(ensureProxy(input, { cli: railway.cli, probe, wait }), /unapplied changes/);
});

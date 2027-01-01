/**
 * Gives a preview's Postgres its own public address, so the GitHub runner can seed it.
 *
 * Usage: `railway-preview-db.mjs ensure` creates the TCP proxy when the preview has none and waits
 * until it answers. `railway-preview-db.mjs url` prints the public connection URL (a secret).
 *
 * The address always comes from the preview's own proxy, never from a variable copied from the base
 * environment, so a seed can't reach the base environment's database.
 *
 * Required env: RAILWAY_PROJECT_ID, BASE_ENV, ENV_NAME.
 */
import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const SERVICE = 'Postgres';
const POSTGRES_PORT = '5432';
const ATTEMPTS = 60;
const RETRY_MS = 5000;

function railwayCli(args) {
  return execFileSync('railway', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function canConnect({ host, port }) {
  return new Promise((resolve) => {
    const socket = connect({ host, port: Number(port), timeout: RETRY_MS });
    const finish = (connected) => {
      socket.destroy();
      resolve(connected);
    };

    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function assertPreview({ baseEnv, envName }) {
  if (!baseEnv || !envName) throw new Error('BASE_ENV and ENV_NAME are required.');
  if (envName === baseEnv) throw new Error(`Refusing to change the base environment "${baseEnv}".`);
}

function readVariables({ envName }, cli) {
  const output = cli(['variables', '--service', SERVICE, '--environment', envName, '--kv']);
  const entries = output
    .split('\n')
    .filter((line) => line.includes('='))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]);

  return Object.fromEntries(entries);
}

function readProxy(variables) {
  const host = variables.RAILWAY_TCP_PROXY_DOMAIN;
  const port = variables.RAILWAY_TCP_PROXY_PORT;

  return host && port ? { host, port } : null;
}

export async function ensureProxy(input, { cli = railwayCli, probe = canConnect, wait = sleep } = {}) {
  assertPreview(input);

  const created = !readProxy(readVariables(input, cli));
  if (created) {
    const output = cli([
      'tcp-proxy',
      'create',
      '--port',
      POSTGRES_PORT,
      '--service',
      SERVICE,
      '--environment',
      input.envName,
      '--project',
      input.projectId,
      '--json'
    ]);
    if (JSON.parse(output).staged) {
      throw new Error(`"${input.envName}" has unapplied changes in Railway. Apply or discard them, then run this again.`);
    }
  }

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const proxy = readProxy(readVariables(input, cli));
    if (proxy && (await probe(proxy))) return { ...proxy, created };

    await wait(RETRY_MS);
  }

  throw new Error(`${SERVICE} in "${input.envName}" has no public address that answers.`);
}

export function publicDatabaseUrl(input, cli = railwayCli) {
  assertPreview(input);

  const variables = readVariables(input, cli);
  const proxy = readProxy(variables);
  if (!proxy) throw new Error(`${SERVICE} in "${input.envName}" has no TCP proxy.`);
  if (!variables.DATABASE_URL) throw new Error(`${SERVICE} in "${input.envName}" has no DATABASE_URL.`);

  const url = new URL(variables.DATABASE_URL);
  url.hostname = proxy.host;
  url.port = proxy.port;

  return url.toString();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const input = {
    projectId: process.env.RAILWAY_PROJECT_ID,
    baseEnv: process.env.BASE_ENV,
    envName: process.env.ENV_NAME
  };

  try {
    if (process.argv[2] === 'url') {
      console.log(publicDatabaseUrl(input));
    } else {
      const { created } = await ensureProxy(input);
      console.log(created ? 'Created a TCP proxy for Postgres.' : 'Postgres already has a TCP proxy.');
    }
  } catch (error) {
    console.error(`::error::${error.stderr || error.message}`);
    process.exitCode = 1;
  }
}

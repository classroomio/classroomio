import { lookup } from 'node:dns/promises';
import { isIP, type LookupFunction } from 'node:net';

import { isPrivateAddress } from './address';

export { isPrivateAddress } from './address';

export type TOutboundUrlPolicy = { allowPrivateNetworks: boolean };

/** `invalid` for a malformed or disallowed URL, `blocked` for a private or internal destination, `unresolved` when DNS has no answer. */
export type TOutboundUrlErrorReason = 'invalid' | 'blocked' | 'unresolved';

/**
 * How a caller words and raises URL errors. `subject` starts every message (`Payload URL`, `Link`), and
 * `allowedPorts`, when set, limits the ports a URL may name; an absent port is the scheme's default.
 */
export type TOutboundUrlRules = {
  subject: string;
  createError: (message: string, reason: TOutboundUrlErrorReason) => Error;
  allowedPorts?: readonly number[];
};

export type TOutboundTarget = { address: string; family: 4 | 6 };

const BLOCKED_HOSTNAMES = new Set(['localhost', 'metadata.google.internal']);
const BLOCKED_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal'];
const DEFAULT_PORT_BY_PROTOCOL: Record<string, number> = { 'https:': 443, 'http:': 80 };

function readHostname(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

/**
 * Validates the URL shape without resolving DNS. Use {@link resolveOutboundTarget} before connecting.
 * Throws the caller's error with a user-presentable message.
 */
export function assertOutboundUrlShape(rawUrl: string, policy: TOutboundUrlPolicy, rules: TOutboundUrlRules): URL {
  let parsed: URL;

  try {
    parsed = new URL(rawUrl);
  } catch {
    throw rules.createError(`${rules.subject} is not a valid URL`, 'invalid');
  }

  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && policy.allowPrivateNetworks)) {
    throw rules.createError(`${rules.subject} must use https`, 'invalid');
  }

  if (parsed.username || parsed.password) {
    throw rules.createError(`${rules.subject} must not contain credentials`, 'invalid');
  }

  if (rules.allowedPorts) {
    const port = parsed.port ? Number(parsed.port) : DEFAULT_PORT_BY_PROTOCOL[parsed.protocol];

    if (!rules.allowedPorts.includes(port)) {
      throw rules.createError(`${rules.subject} must use the standard web port`, 'invalid');
    }
  }

  if (policy.allowPrivateNetworks) return parsed;

  const hostname = readHostname(parsed);

  if (BLOCKED_HOSTNAMES.has(hostname) || BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    throw rules.createError(`${rules.subject} must not point to a local or internal host`, 'blocked');
  }

  if (isIP(hostname) && isPrivateAddress(hostname)) {
    throw rules.createError(`${rules.subject} must not point to a private network address`, 'blocked');
  }

  return parsed;
}

/**
 * Resolves the hostname and rejects it when any answer is a private address, returning
 * a vetted address to connect to so a later DNS change cannot redirect the request.
 */
export async function resolveOutboundTarget(
  url: URL,
  policy: TOutboundUrlPolicy,
  rules: TOutboundUrlRules
): Promise<TOutboundTarget> {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const literalFamily = isIP(hostname);

  if (literalFamily) {
    if (!policy.allowPrivateNetworks && isPrivateAddress(hostname)) {
      throw rules.createError(`${rules.subject} must not point to a private network address`, 'blocked');
    }

    return { address: hostname, family: literalFamily as 4 | 6 };
  }

  let answers: { address: string; family: number }[];

  try {
    answers = await lookup(hostname, { all: true });
  } catch {
    throw rules.createError(`${rules.subject} host could not be resolved`, 'unresolved');
  }

  if (answers.length === 0) {
    throw rules.createError(`${rules.subject} host could not be resolved`, 'unresolved');
  }

  if (!policy.allowPrivateNetworks && answers.some((answer) => isPrivateAddress(answer.address))) {
    throw rules.createError(`${rules.subject} must not point to a private network address`, 'blocked');
  }

  return { address: answers[0].address, family: answers[0].family as 4 | 6 };
}

/**
 * Answers every DNS lookup for the request with the already vetted address. Node asks for a list of
 * addresses when `autoSelectFamily` is on, which is the default from Node 20.
 */
export function createPinnedLookup(target: { address: string; family: number }): LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all) {
      callback(null, [{ address: target.address, family: target.family }]);

      return;
    }

    callback(null, target.address, target.family);
  };
}

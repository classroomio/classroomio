import dns from 'node:dns/promises';
import http from 'node:http';
import net, { isIP, type AddressInfo, type LookupFunction } from 'node:net';
import { pipeline } from 'node:stream';

import { log } from '../../utils/logger';

/** Set on the proxy's own 403 when it refuses a destination; holds the refused address, or the hostname it could not resolve. */
export const EGRESS_REFUSED_HEADER = 'x-egress-refused';

const IDLE_TIMEOUT_MS = 60_000;
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
]);

export interface EgressProxyOptions {
  /** Whether a connection to this address, resolved for this hostname, may be opened. */
  allowAddress(ipAddress: string, hostname: string): boolean;
  /** Resolves a hostname to every address it has. Default: the system resolver. */
  resolve?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

export interface EgressRefusal {
  hostname: string;
  port: number;
  /** The address that failed the check, or the hostname when it did not resolve. */
  address: string;
}

export interface EgressProxy {
  /** The proxy's URL, for Chromium's `proxy.server`. */
  server: string;
  /** Where the proxy listens: the server address the browser reports for every response it relayed. */
  address: { ipAddress: string; port: number };
  /** Calls `listener` with each destination the proxy refuses, before the browser learns of it; returns a function that stops the calls. */
  onRefused(listener: (refusal: EgressRefusal) => void): () => void;
  close(): Promise<void>;
}

/**
 * The headers a proxy passes on to the next connection: without the hop-by-hop fields, every field `Connection` names
 * (RFC 9110 §7.6.1), and the names in `omit`.
 */
export function forwardableHeaders(
  headers: http.IncomingHttpHeaders,
  omit: ReadonlyArray<string> = []
): http.OutgoingHttpHeaders {
  const connectionNamed = String(headers.connection ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  const dropped = new Set([...HOP_BY_HOP_HEADERS, ...connectionNamed, ...omit]);

  return Object.fromEntries(Object.entries(headers).filter(([name]) => !dropped.has(name)));
}

/**
 * Resolves a hostname once and checks every address it has. Returns a lookup that hands out exactly those addresses, so
 * the connection goes to an address that was checked; or the address (or unresolvable hostname) it refused.
 */
async function pinnedLookup(
  hostname: string,
  options: EgressProxyOptions
): Promise<{ lookup: LookupFunction; refused: null } | { lookup: null; refused: string }> {
  const family = isIP(hostname);
  const resolve = options.resolve ?? ((name: string) => dns.lookup(name, { all: true }));
  const addresses = family ? [{ address: hostname, family }] : await resolve(hostname).catch(() => []);
  const refused =
    addresses.length === 0
      ? hostname
      : addresses.find((entry) => !options.allowAddress(entry.address, hostname))?.address;
  if (refused) return { lookup: null, refused };

  const lookup: LookupFunction = (_name, lookupOptions, callback) => {
    if (lookupOptions.all) return callback(null, addresses);

    callback(null, addresses[0].address, addresses[0].family);
  };

  return { lookup, refused: null };
}

/**
 * Starts a forward proxy on an ephemeral loopback port for a browser's traffic. For each plain-HTTP request and each
 * CONNECT tunnel it resolves the destination once, refuses it with a 403 when any address fails `allowAddress`, and
 * otherwise connects to the checked address, so a DNS answer that changes in between cannot redirect the connection.
 * TLS inside a tunnel stays end to end between the browser and the site. Requests addressed to the proxy itself, and
 * anything but `http:` URLs and host:port tunnels, get a 400. A plain-HTTP response never carries `EGRESS_REFUSED_HEADER`
 * from the origin, a body the origin cuts short closes the browser's response too, and a client that leaves while its
 * destination is resolved gets no upstream connection.
 */
export async function startEgressProxy(options: EgressProxyOptions): Promise<EgressProxy> {
  const sockets = new Set<net.Socket>();
  const refusalListeners = new Set<(refusal: EgressRefusal) => void>();
  const announceRefusal = (refusal: EgressRefusal) => {
    log.warn('course builder egress proxy: refused a destination', { ...refusal });
    for (const listener of refusalListeners) listener(refusal);
  };

  const server = http.createServer(async (request, response) => {
    const target = URL.parse(request.url ?? '');
    if (target?.protocol !== 'http:' || target.username || target.password) {
      response.writeHead(400).end();
      return;
    }

    const hostname = target.hostname.replace(/^\[|\]$/g, '');
    const port = Number(target.port) || 80;
    const pinned = await pinnedLookup(hostname, options);
    if (request.socket.destroyed) return;

    if (!pinned.lookup) {
      announceRefusal({ hostname, port, address: pinned.refused });
      response.writeHead(403, { [EGRESS_REFUSED_HEADER]: pinned.refused }).end();
      return;
    }

    const headers = forwardableHeaders(request.headers);
    const upstream = http.request(
      {
        host: hostname,
        port,
        method: request.method,
        path: `${target.pathname}${target.search}`,
        headers: { ...headers, host: target.host },
        lookup: pinned.lookup,
        agent: false
      },
      (upstreamResponse) => {
        const responseHeaders = forwardableHeaders(upstreamResponse.headers, [EGRESS_REFUSED_HEADER]);
        response.writeHead(upstreamResponse.statusCode ?? 502, responseHeaders);
        pipeline(upstreamResponse, response, () => undefined);
      }
    );
    upstream.setTimeout(IDLE_TIMEOUT_MS, () => upstream.destroy(new Error('egress upstream timeout')));
    upstream.on('error', () => {
      if (response.headersSent) response.destroy();
      else response.writeHead(502).end();
    });
    response.on('close', () => upstream.destroy());
    request.pipe(upstream);
  });

  server.on('connect', async (request: http.IncomingMessage, socket: net.Socket, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    const target = URL.parse(`http://${request.url ?? ''}`);
    if (
      !target ||
      target.port === '' ||
      target.pathname !== '/' ||
      target.search ||
      target.username ||
      target.password
    ) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }

    const hostname = target.hostname.replace(/^\[|\]$/g, '');
    const port = Number(target.port) || 80;
    const pinned = await pinnedLookup(hostname, options);
    if (socket.destroyed || socket.readableEnded) return;

    if (!pinned.lookup) {
      announceRefusal({ hostname, port, address: pinned.refused });
      socket.end(`HTTP/1.1 403 Forbidden\r\n${EGRESS_REFUSED_HEADER}: ${pinned.refused}\r\n\r\n`);
      return;
    }

    let established = false;
    const upstream = net.connect({
      host: hostname,
      port,
      lookup: pinned.lookup
    });
    upstream.setTimeout(IDLE_TIMEOUT_MS, () => upstream.destroy(new Error('egress upstream timeout')));
    upstream.on('connect', () => {
      established = true;
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on('error', () => {
      if (established) socket.destroy();
      else socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    });
    upstream.on('close', () => {
      if (established) socket.destroy();
    });
    socket.on('close', () => upstream.destroy());
  });

  server.on('connection', (socket: net.Socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port } = server.address() as AddressInfo;

  return {
    server: `http://127.0.0.1:${port}`,
    address: { ipAddress: '127.0.0.1', port },
    onRefused: (listener) => {
      refusalListeners.add(listener);

      return () => refusalListeners.delete(listener);
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        for (const socket of sockets) socket.destroy();
      })
  };
}

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type * as OpenAIModule from 'openai';
import type { ClientOptions } from 'openai';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { WHISPER_REQUEST_TIMEOUT_MS, transcribeAudioFile } from './openai';

const TEST_TIMEOUT_MS = 200;

const harness = vi.hoisted(() => ({
  baseURL: '',
  constructedWith: [] as ClientOptions[]
}));

vi.mock('openai', async (importOriginal) => {
  const actual = await importOriginal<typeof OpenAIModule>();

  class RecordingOpenAI extends actual.default {
    constructor(options: ClientOptions) {
      harness.constructedWith.push(options);
      super({ ...options, baseURL: harness.baseURL, timeout: TEST_TIMEOUT_MS });
    }
  }

  return { ...actual, default: RecordingOpenAI };
});

type Responder = 'hang' | 'server-error';

let server: Server;
let responder: Responder = 'hang';
let transcriptionRequests = 0;
let workDir: string;
let audioPath: string;

beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url?.endsWith('/audio/transcriptions')) transcriptionRequests += 1;

    request.resume();
    if (responder === 'server-error') {
      response.writeHead(500, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: 'boom' } }));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  harness.baseURL = `http://127.0.0.1:${port}/v1`;

  workDir = await mkdtemp(path.join(tmpdir(), 'whisper-test-'));
  audioPath = path.join(workDir, 'audio.mp3');
  await writeFile(audioPath, Buffer.alloc(1024));
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(workDir, { recursive: true, force: true });
});

beforeEach(() => {
  transcriptionRequests = 0;
  harness.constructedWith.length = 0;
});

afterEach(() => {
  server.closeAllConnections();
});

describe('transcribeAudioFile', () => {
  it('builds the client with no SDK retries and the long Whisper timeout', async () => {
    responder = 'server-error';

    await expect(transcribeAudioFile({ apiKey: 'sk-test', localPath: audioPath })).rejects.toThrow();

    expect(harness.constructedWith).toEqual([
      expect.objectContaining({ maxRetries: 0, timeout: WHISPER_REQUEST_TIMEOUT_MS })
    ]);
    expect(WHISPER_REQUEST_TIMEOUT_MS).toBeGreaterThan(10 * 60 * 1000);
  });

  it('sends exactly one billed request when the request times out', async () => {
    responder = 'hang';

    await expect(transcribeAudioFile({ apiKey: 'sk-test', localPath: audioPath })).rejects.toThrow(
      'Request timed out.'
    );

    expect(transcriptionRequests).toBe(1);
  });

  it('sends exactly one billed request when OpenAI answers with a server error', async () => {
    responder = 'server-error';

    await expect(transcribeAudioFile({ apiKey: 'sk-test', localPath: audioPath })).rejects.toThrow();

    expect(transcriptionRequests).toBe(1);
  });
});

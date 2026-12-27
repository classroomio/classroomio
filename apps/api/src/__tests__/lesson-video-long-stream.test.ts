import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@api/services/lesson-video/config', () => ({ LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS: 100 }));

import { startGeneration } from '@api/services/lesson-video/service-client';

const generation = {
  organizationId: 'org-1',
  courseId: 'course-1',
  lessonId: 'lesson-1',
  courseTitle: 'Biology',
  lessonTitle: 'Leaves',
  text: 'Leaves are green.',
  language: 'en',
  theme: 'chalkboard',
  voice: 'cloud' as const,
  contentHash: 'hash',
  force: false
};

describe('a generation that runs longer than the call timeout', () => {
  let server: Server;
  let opens = true;
  let refuses = false;

  beforeAll(async () => {
    server = createServer((_request, response) => {
      if (!opens) return;

      if (refuses) {
        response.writeHead(500, { 'content-type': 'application/json' });
        response.write('{"error":');

        return;
      }

      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.write('first ');
      setTimeout(() => response.end('last'), 300);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  function start() {
    const { port } = server.address() as AddressInfo;
    const config = { serviceUrl: `http://127.0.0.1:${port}`, serviceKey: 'key', playerOrigin: '' };

    return startGeneration(config, generation, new AbortController().signal);
  }

  it('is read to its end once it has opened', async () => {
    const response = await start();

    expect(await response.text()).toBe('first last');
  });

  it('is given up when the service starts a refusal and never ends it', async () => {
    refuses = true;

    await expect(start()).rejects.toMatchObject({ statusCode: 502 });
    refuses = false;
  });

  it('is given up when it never opens', async () => {
    opens = false;

    await expect(start()).rejects.toMatchObject({ statusCode: 503 });
  });
});

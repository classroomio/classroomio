import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMocks = vi.hoisted(() => ({
  PluginRevokedReleaseError: class PluginRevokedReleaseError extends Error {
    constructor(public readonly pluginId = 'com.example.reading-timer') {
      super(`Plugin ${pluginId} is revoked and cannot accept new releases`);
      this.name = 'PluginRevokedReleaseError';
    }
  },
  PluginVersionDigestConflictError: class PluginVersionDigestConflictError extends Error {
    pluginId = 'com.example.reading-timer';
    version = '1.2.0';
    existingDigest = `sha256-${'9'.repeat(64)}`;
  },
  registerPluginReleaseBatch: vi.fn()
}));

const storageMocks = vi.hoisted(() => ({
  getFromS3: vi.fn()
}));

vi.mock('@cio/db/queries/plugin', () => dbMocks);
vi.mock('@cio/core/utils/s3', () => storageMocks);

import { internalPluginReleasesRouter } from '@api/routes/internal/plugin-releases';
import { registerInternalReleases } from '@api/services/plugin/release';
import { MAX_PLUGIN_EXTRACTED_BYTES, parseTarGz } from '@api/services/plugin/release-validation';

const pluginReleaseWorkflowUrl = (runId = '123') => `https://github.com/classroomio/plugins/actions/runs/${runId}`;

function createTarHeader(filePath: string, size: number): Buffer {
  const buf = Buffer.alloc(512);
  buf.write(filePath, 0, 100, 'utf8');
  buf.write('0000644\0', 100, 8, 'utf8');
  buf.write('0000000\0', 108, 8, 'utf8');
  buf.write('0000000\0', 116, 8, 'utf8');
  buf.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'utf8');
  buf.write('00000000000\0', 136, 12, 'utf8');
  buf.write('        ', 148, 8, 'utf8');
  buf.write('0', 156, 1, 'utf8');
  buf.write('ustar\0', 257, 6, 'utf8');
  buf.write('00', 263, 2, 'utf8');

  let checksum = 0;
  for (let i = 0; i < 512; i++) checksum += buf[i];
  buf.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'utf8');
  return buf;
}

function createTestArchive(files: { path: string; content: string }[]): { buffer: Buffer; digest: string } {
  const chunks: Buffer[] = [];
  for (const file of files) {
    const contentBuf = Buffer.from(file.content, 'utf8');
    chunks.push(createTarHeader(file.path, contentBuf.length));
    chunks.push(contentBuf);
    const remainder = contentBuf.length % 512;
    if (remainder > 0) {
      chunks.push(Buffer.alloc(512 - remainder));
    }
  }
  chunks.push(Buffer.alloc(1024));
  const tarBuffer = Buffer.concat(chunks);
  const tarGz = zlib.gzipSync(tarBuffer);
  const digest = `sha256-${crypto.createHash('sha256').update(tarGz).digest('hex')}`;
  return { buffer: tarGz, digest };
}

describe('PR-First Plugin Releases', () => {
  const deployToken = 'test-deploy-token-secret-with-at-least-32-characters';

  const validManifest = {
    manifestVersion: 1,
    id: 'com.example.reading-timer',
    slug: 'reading-timer',
    name: 'Reading Timer',
    version: '1.2.0',
    description: 'Tracks reading time in lessons',
    publisher: 'Community Dev',
    engines: {
      classroomio: '^1.0.0',
      pluginApi: '^1.0.0'
    },
    permissions: {
      required: ['course.metadata:read'],
      optional: []
    },
    dataPolicy: {
      storesCustomerData: false
    }
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PLUGIN_RELEASE_DEPLOY_TOKEN = deployToken;
    process.env.PLUGIN_ASSET_BUCKET = 'test-plugin-bucket';
    dbMocks.registerPluginReleaseBatch.mockImplementation(
      async (
        registrations: Array<{
          version: { pluginId: string; version: string; artifactDigest: string };
        }>
      ) =>
        registrations.map((registration) => ({
          pluginId: registration.version.pluginId,
          version: registration.version.version,
          artifactDigest: registration.version.artifactDigest,
          status: 'created'
        }))
    );
  });

  describe('Route: POST /internal/plugin-releases', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const response = await internalPluginReleasesRouter.request('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: []
        })
      });

      expect(response.status).toBe(401);
    });

    it('rejects requests with invalid deploy token with 401', async () => {
      const response = await internalPluginReleasesRouter.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer wrong-deploy-token'
        },
        body: JSON.stringify({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: []
        })
      });

      expect(response.status).toBe(401);
    });

    it('fails closed when the dedicated deploy token is not configured', async () => {
      delete process.env.PLUGIN_RELEASE_DEPLOY_TOKEN;

      const response = await internalPluginReleasesRouter.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deployToken}`
        },
        body: JSON.stringify({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: []
        })
      });

      expect(response.status).toBe(503);
    });

    it('rejects requests with malformed body with 400', async () => {
      const response = await internalPluginReleasesRouter.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deployToken}`
        },
        body: JSON.stringify({
          sourceCommit: 'not-a-40-char-sha',
          workflowRunUrl: 'not-a-url',
          releases: []
        })
      });

      expect(response.status).toBe(400);
    });
  });

  describe('Service: registerInternalReleases', () => {
    it('rejects a landing template release when a declared thumbnail is missing from the archive', async () => {
      const landingTemplatesManifest = {
        ...validManifest,
        runtime: {
          ui: {
            entrypoints: {
              picker: 'dist/picker.html',
              renderer: 'dist/render.html'
            }
          }
        },
        contributes: {
          slots: [
            {
              id: 'landing-templates-picker',
              target: 'landing.templates',
              renderMode: 'custom',
              pickerEntrypoint: 'picker',
              publicRendererEntrypoint: 'renderer',
              publicViewModelVersion: 1,
              templates: [
                {
                  id: 'atelier',
                  name: 'Atelier',
                  thumbnail: 'assets/thumbnails/atelier.png'
                }
              ]
            }
          ]
        }
      };
      const archive = createTestArchive([
        { path: 'plugin.json', content: JSON.stringify(landingTemplatesManifest) },
        { path: 'dist/picker.html', content: '<!doctype html>' },
        { path: 'dist/render.html', content: '<!doctype html>' }
      ]);
      storageMocks.getFromS3.mockResolvedValue({
        success: true,
        data: { Body: { transformToByteArray: async () => new Uint8Array(archive.buffer) } }
      });

      await expect(
        registerInternalReleases({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: [
            {
              pluginId: 'com.example.reading-timer',
              version: '1.2.0',
              artifactDigest: archive.digest,
              kind: 'community'
            }
          ]
        })
      ).rejects.toThrow('landing template thumbnail');
    });

    it('rejects third-party releases attempting to declare runtime.allowUnsafeEval with 400', async () => {
      const thirdPartyManifestWithEval = {
        ...validManifest,
        runtime: {
          allowUnsafeEval: true
        }
      };
      const archive = createTestArchive([{ path: 'plugin.json', content: JSON.stringify(thirdPartyManifestWithEval) }]);
      storageMocks.getFromS3.mockResolvedValue({
        success: true,
        data: { Body: { transformToByteArray: async () => new Uint8Array(archive.buffer) } }
      });

      await expect(
        registerInternalReleases({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: [
            {
              pluginId: 'com.example.reading-timer',
              version: '1.2.0',
              artifactDigest: archive.digest,
              kind: 'community'
            }
          ]
        })
      ).rejects.toThrow('Only first-party plugins may enable unsafe-eval runtime execution');
    });

    it('rejects duplicate plugin IDs in the same request with 400', async () => {
      await expect(
        registerInternalReleases({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: [
            {
              pluginId: 'com.example.reading-timer',
              version: '1.2.0',
              artifactDigest: `sha256-${'1'.repeat(64)}`,
              kind: 'community'
            },
            {
              pluginId: 'com.example.reading-timer',
              version: '1.3.0',
              artifactDigest: `sha256-${'2'.repeat(64)}`,
              kind: 'community'
            }
          ]
        })
      ).rejects.toThrow('Duplicate plugin ID');
    });

    it('rejects when the release archive is not found in storage with 404', async () => {
      storageMocks.getFromS3.mockResolvedValue({ success: false, data: null });

      await expect(
        registerInternalReleases({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: [
            {
              pluginId: 'com.example.reading-timer',
              version: '1.2.0',
              artifactDigest: `sha256-${'1'.repeat(64)}`,
              kind: 'community'
            }
          ]
        })
      ).rejects.toThrow('archive not found');
    });

    it('rejects version conflict when existing version has a different digest with 409', async () => {
      dbMocks.registerPluginReleaseBatch.mockRejectedValue(new dbMocks.PluginVersionDigestConflictError());
      const archive = createTestArchive([{ path: 'plugin.json', content: JSON.stringify(validManifest) }]);
      storageMocks.getFromS3.mockResolvedValue({
        success: true,
        data: { Body: { transformToByteArray: async () => new Uint8Array(archive.buffer) } }
      });

      await expect(
        registerInternalReleases({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: [
            {
              pluginId: 'com.example.reading-timer',
              version: '1.2.0',
              artifactDigest: archive.digest,
              kind: 'community'
            }
          ]
        })
      ).rejects.toThrow('already exists with a different digest');
    });

    it('handles idempotent replay when version exists with the exact same digest', async () => {
      const archive = createTestArchive([{ path: 'plugin.json', content: JSON.stringify(validManifest) }]);
      storageMocks.getFromS3.mockResolvedValue({
        success: true,
        data: { Body: { transformToByteArray: async () => new Uint8Array(archive.buffer) } }
      });
      dbMocks.registerPluginReleaseBatch.mockResolvedValue([
        {
          pluginId: 'com.example.reading-timer',
          version: '1.2.0',
          artifactDigest: archive.digest,
          status: 'already_registered'
        }
      ]);

      const result = await registerInternalReleases({
        sourceCommit: 'a'.repeat(40),
        workflowRunUrl: pluginReleaseWorkflowUrl(),
        releases: [
          {
            pluginId: 'com.example.reading-timer',
            version: '1.2.0',
            artifactDigest: archive.digest,
            kind: 'community'
          }
        ]
      });

      expect(result.registered).toHaveLength(1);
      expect(result.registered[0].status).toBe('already_registered');
      expect(dbMocks.registerPluginReleaseBatch).toHaveBeenCalledOnce();
    });

    it('successfully registers an approved release with provenance metadata', async () => {
      const archive = createTestArchive([{ path: 'plugin.json', content: JSON.stringify(validManifest) }]);

      storageMocks.getFromS3.mockResolvedValue({
        success: true,
        data: {
          Body: {
            transformToByteArray: async () => new Uint8Array(archive.buffer)
          }
        }
      });

      const sourceCommit = 'b'.repeat(40);
      const workflowRunUrl = pluginReleaseWorkflowUrl('456');

      const result = await registerInternalReleases({
        sourceCommit,
        workflowRunUrl,
        releases: [
          {
            pluginId: 'com.example.reading-timer',
            version: '1.2.0',
            artifactDigest: archive.digest,
            kind: 'community'
          }
        ]
      });

      expect(result.registered).toHaveLength(1);
      expect(result.registered[0].status).toBe('created');
      expect(result.registered[0].artifactDigest).toBe(archive.digest);

      expect(dbMocks.registerPluginReleaseBatch).toHaveBeenCalledWith([
        expect.objectContaining({
          plugin: expect.objectContaining({
            id: 'com.example.reading-timer',
            slug: 'reading-timer',
            publisherId: null,
            status: 'published',
            distribution: 'public'
          }),
          version: expect.objectContaining({
            pluginId: 'com.example.reading-timer',
            version: '1.2.0',
            artifactDigest: archive.digest,
            sourceCommit,
            releaseRunUrl: workflowRunUrl,
            releasedBy: 'github-actions',
            reviewStatus: 'approved'
          })
        })
      ]);
    });

    it('rejects releases for revoked plugins with 409', async () => {
      dbMocks.registerPluginReleaseBatch.mockRejectedValue(
        new dbMocks.PluginRevokedReleaseError('com.example.reading-timer')
      );
      const archive = createTestArchive([{ path: 'plugin.json', content: JSON.stringify(validManifest) }]);
      storageMocks.getFromS3.mockResolvedValue({
        success: true,
        data: { Body: { transformToByteArray: async () => new Uint8Array(archive.buffer) } }
      });

      await expect(
        registerInternalReleases({
          sourceCommit: 'a'.repeat(40),
          workflowRunUrl: pluginReleaseWorkflowUrl(),
          releases: [
            {
              pluginId: 'com.example.reading-timer',
              version: '1.2.0',
              artifactDigest: archive.digest,
              kind: 'community'
            }
          ]
        })
      ).rejects.toMatchObject({
        code: 'PLUGIN_REVOKED',
        statusCode: 409
      });
    });

    it('assigns classroomio publisherId for first-party releases', async () => {
      const firstPartyManifest = {
        ...validManifest,
        id: 'com.classroomio.sample',
        publisher: 'classroomio'
      };
      delete (firstPartyManifest as { slug?: string }).slug;

      const archive = createTestArchive([{ path: 'plugin.json', content: JSON.stringify(firstPartyManifest) }]);
      storageMocks.getFromS3.mockResolvedValue({
        success: true,
        data: { Body: { transformToByteArray: async () => new Uint8Array(archive.buffer) } }
      });

      await registerInternalReleases({
        sourceCommit: 'a'.repeat(40),
        workflowRunUrl: pluginReleaseWorkflowUrl(),
        releases: [
          {
            pluginId: 'com.classroomio.sample',
            version: '1.2.0',
            artifactDigest: archive.digest,
            kind: 'first-party'
          }
        ]
      });

      expect(dbMocks.registerPluginReleaseBatch).toHaveBeenCalledWith([
        expect.objectContaining({
          plugin: expect.objectContaining({
            id: 'com.classroomio.sample',
            slug: 'sample',
            publisherId: 'classroomio'
          })
        })
      ]);
    });

    it('assigns collision-resistant fallback slugs when community plugins omit manifest.slug', async () => {
      const manifestA = { ...validManifest, id: 'com.acme.quiz' };
      const manifestB = { ...validManifest, id: 'io.beta.quiz' };
      delete (manifestA as { slug?: string }).slug;
      delete (manifestB as { slug?: string }).slug;

      const archiveA = createTestArchive([{ path: 'plugin.json', content: JSON.stringify(manifestA) }]);
      const archiveB = createTestArchive([{ path: 'plugin.json', content: JSON.stringify(manifestB) }]);

      storageMocks.getFromS3
        .mockResolvedValueOnce({
          success: true,
          data: { Body: { transformToByteArray: async () => new Uint8Array(archiveA.buffer) } }
        })
        .mockResolvedValueOnce({
          success: true,
          data: { Body: { transformToByteArray: async () => new Uint8Array(archiveB.buffer) } }
        });

      await registerInternalReleases({
        sourceCommit: 'a'.repeat(40),
        workflowRunUrl: pluginReleaseWorkflowUrl(),
        releases: [
          {
            pluginId: 'com.acme.quiz',
            version: '1.2.0',
            artifactDigest: archiveA.digest,
            kind: 'community'
          },
          {
            pluginId: 'io.beta.quiz',
            version: '1.2.0',
            artifactDigest: archiveB.digest,
            kind: 'community'
          }
        ]
      });

      const passedRegistrations = dbMocks.registerPluginReleaseBatch.mock.calls[0][0] as Array<{
        plugin: { slug: string };
      }>;
      const slugA = passedRegistrations[0].plugin.slug;
      const slugB = passedRegistrations[1].plugin.slug;
      expect(slugA).not.toBe(slugB);
      expect(slugA).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(slugB).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    });

    it('rejects gzip bombs exceeding MAX_PLUGIN_EXTRACTED_BYTES with 413', () => {
      const oversizedPayload = Buffer.alloc(MAX_PLUGIN_EXTRACTED_BYTES + 1024);
      const compressedBomb = zlib.gzipSync(oversizedPayload);

      expect(() => parseTarGz(compressedBomb)).toThrowError(
        expect.objectContaining({
          code: 'ARCHIVE_TOO_LARGE',
          statusCode: 413
        })
      );
    });
  });
});

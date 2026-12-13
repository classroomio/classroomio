import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { assertZipWithinBounds } from '@cio/core/services/agent/document';

const coreRequire = createRequire(path.resolve(__dirname, '../../../../packages/core/package.json'));
type ZipBuilder = {
  file(name: string, content: Buffer): void;
  generateAsync(options: { type: 'nodebuffer'; compression: 'DEFLATE' }): Promise<Buffer>;
};

const JSZip = coreRequire('jszip') as new () => ZipBuilder;

async function buildZip(entries: Record<string, Buffer>): Promise<Buffer> {
  const zip = new JSZip();

  for (const [name, content] of Object.entries(entries)) {
    zip.file(name, content);
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

describe('assertZipWithinBounds', () => {
  it('accepts a small archive', async () => {
    const archive = await buildZip({ 'content.xml': Buffer.from('<text:p>hello</text:p>') });

    await expect(assertZipWithinBounds(archive)).resolves.toBeUndefined();
  });

  it('rejects an archive that inflates past the cap', async () => {
    const archive = await buildZip({ 'content.xml': Buffer.alloc(80 * 1024 * 1024, 0x61) });

    expect(archive.length).toBeLessThan(5 * 1024 * 1024);
    await expect(assertZipWithinBounds(archive)).rejects.toThrow('inflates beyond');
  });

  it('rejects an archive with too many entries', async () => {
    const entries: Record<string, Buffer> = {};

    for (let index = 0; index < 2_100; index += 1) {
      entries[`f${index}.xml`] = Buffer.from('x');
    }

    await expect(assertZipWithinBounds(await buildZip(entries))).rejects.toThrow('too many entries');
  });
});

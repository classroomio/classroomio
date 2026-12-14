import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  MIGRATION_ARCHIVE_LIMITS,
  detectMigrationFileFormat,
  openMigrationArchive
} from '@cio/core/services/migration/archive';

import { tarGz, zip } from './fixtures/migration-archives';

describe('migration archives', () => {
  let dir: string;
  const file = async (name: string, bytes: Buffer | string) => {
    const path = join(dir, name);
    await writeFile(path, bytes);
    return path;
  };
  const extractedDirs = async () =>
    (await readdir(tmpdir())).filter((name) => name.startsWith('cio-migration-archive-'));
  const small = { ...MIGRATION_ARCHIVE_LIMITS, maxEntries: 3, maxTotalBytes: 1024 };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'migration-archive-test-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('detects the format from the content, whatever the extension says', async () => {
    expect(await detectMigrationFileFormat(await file('course.json', zip([{ name: 'a.txt' }])))).toBe('zip');
    expect(await detectMigrationFileFormat(await file('backup.imscc', tarGz([{ name: 'a.txt' }])))).toBe('tar_gz');
    expect(await detectMigrationFileFormat(await file('backup.mbz', '﻿  {"formatVersion":1}'))).toBe('json');
    expect(await detectMigrationFileFormat(await file('package.json', '<html>not a package</html>'))).toBeNull();
  });

  it('opens a safe zip and copies a file out, capped', async () => {
    const archive = await openMigrationArchive(
      await file(
        'ok.zip',
        zip([
          { name: 'dir/', unixMode: 0o40755 },
          { name: 'dir/a.txt', data: Buffer.from('hello'), deflate: true }
        ])
      ),
      'zip'
    );
    try {
      expect(archive.files).toEqual(['dir/a.txt']);
      const copied = await archive.extract('dir/a.txt', 100);
      expect(await readFile(copied.filePath, 'utf8')).toBe('hello');
      await copied.dispose();
      await expect(archive.extract('dir/a.txt', 4)).rejects.toThrow('file_too_large');
    } finally {
      await archive.close();
    }
  });

  it('opens a safe tar.gz and copies a file out, capped', async () => {
    const archive = await openMigrationArchive(
      await file(
        'ok.tgz',
        tarGz([
          { name: 'course/', type: '5' },
          { name: 'course/b.xml', data: Buffer.from('<b/>') }
        ])
      ),
      'tar_gz'
    );
    try {
      expect(archive.files).toEqual(['course/b.xml']);
      expect(await readFile((await archive.extract('course/b.xml', 100)).filePath, 'utf8')).toBe('<b/>');
      await expect(archive.extract('course/b.xml', 2)).rejects.toThrow('file_too_large');
    } finally {
      await archive.close();
    }
  });

  it.each([
    ['a zip bomb', zip([{ name: 'zeros', data: Buffer.alloc(20 * 1024 * 1024), deflate: true }]), 'compression_bomb'],
    ['a parent-directory path', zip([{ name: '../evil.txt', data: Buffer.from('x') }]), 'unsafe_path'],
    ['an absolute path', zip([{ name: '/etc/evil', data: Buffer.from('x') }]), 'unsafe_path'],
    ['a symlink', zip([{ name: 'link', data: Buffer.from('/etc/passwd'), unixMode: 0o120777 }]), 'symlink_rejected'],
    ['an encrypted entry', zip([{ name: 'secret', data: Buffer.from('x'), encrypted: true }]), 'encrypted_entry']
  ])('rejects %s in a zip before extracting anything', async (_label, bytes, code) => {
    const before = await extractedDirs();
    await expect(openMigrationArchive(await file('bad.zip', bytes), 'zip')).rejects.toThrow(code);
    expect(await extractedDirs()).toEqual(before);
  });

  it('rejects a zip over the entry or size limit', async () => {
    const many = zip(['a', 'b', 'c', 'd'].map((name) => ({ name, data: Buffer.from(name) })));
    await expect(openMigrationArchive(await file('many.zip', many), 'zip', small)).rejects.toThrow('too_many_entries');
    const big = zip([{ name: 'big', data: Buffer.alloc(2048, 1) }]);
    await expect(openMigrationArchive(await file('big.zip', big), 'zip', small)).rejects.toThrow('total_too_large');
  });

  it('stops a zip entry that inflates past its declared size', async () => {
    const lying = zip([{ name: 'small', data: Buffer.alloc(5 * 1024 * 1024, 7), deflate: true, declaredSize: 10 }]);
    const archive = await openMigrationArchive(await file('lying.zip', lying), 'zip');
    try {
      await expect(archive.extract('small', 1024)).rejects.toThrow();
    } finally {
      await archive.close();
    }
  });

  it.each([
    ['a gzip bomb', tarGz([{ name: 'zeros', data: Buffer.alloc(30 * 1024 * 1024) }]), 'compression_bomb'],
    ['a parent-directory path', tarGz([{ name: '../evil.txt', data: Buffer.from('x') }]), 'unsafe_path'],
    ['an absolute path', tarGz([{ name: '/etc/evil', data: Buffer.from('x') }]), 'unsafe_path'],
    ['a symlink', tarGz([{ name: 'link', type: '2', linkname: '/etc/passwd' }]), 'symlink_rejected'],
    ['a hard link', tarGz([{ name: 'hard', type: '1', linkname: '/etc/passwd' }]), 'symlink_rejected'],
    ['a device file', tarGz([{ name: 'dev', type: '3' }]), 'unsafe_path']
  ])('rejects %s in a tar.gz before extracting anything', async (_label, bytes, code) => {
    const before = await extractedDirs();
    await expect(openMigrationArchive(await file('bad.tgz', bytes), 'tar_gz')).rejects.toThrow(code);
    expect(await extractedDirs()).toEqual(before);
  });

  it('rejects a tar.gz over the entry or size limit', async () => {
    const many = tarGz(['a', 'b', 'c', 'd'].map((name) => ({ name, data: Buffer.from(name) })));
    await expect(openMigrationArchive(await file('many.tgz', many), 'tar_gz', small)).rejects.toThrow(
      'too_many_entries'
    );
    const big = tarGz([{ name: 'big', data: Buffer.alloc(2048, 1) }]);
    await expect(openMigrationArchive(await file('big.tgz', big), 'tar_gz', small)).rejects.toThrow('total_too_large');
  });

  it('rejects a file that is not an archive', async () => {
    await expect(openMigrationArchive(await file('junk.zip', 'PK\u0003\u0004 not really'), 'zip')).rejects.toThrow(
      'not_a_zip'
    );
    await expect(openMigrationArchive(await file('junk.tgz', gzipSync('not a tar')), 'tar_gz')).rejects.toThrow();
  });
});

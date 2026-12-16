import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mintIntegrityJobToken, verifyIntegrityJobToken } from '@cio/core/services/integrity/engine-token';
import { FakeIntegrityEngine } from '@cio/core/services/integrity/fake-engine';
import { extractIntegrityAnswerText, htmlToIntegrityText } from '@cio/core/services/integrity/answer-text';
import { DEFAULT_INTEGRITY_ORG_POLICY, resolveIntegrityExercisePolicy } from '@cio/core/services/integrity/policy';
import { assertZipExpandsWithin } from '@cio/core/utils/zip-budget';
import { canUseIntegrity } from '@cio/utils/plans';
import type { TIntegrityEngineCheckRequest } from '@cio/utils/validation/integrity';

const ESSAY =
  'Photosynthesis turns light energy into chemical energy inside the chloroplasts of plant cells. ' +
  'Without it, almost every food chain on the planet would collapse within a single season.';

function checkRequest(tenantId: string, documentId: string, groupKey: string): TIntegrityEngineCheckRequest {
  return {
    tenantId,
    checkId: `check-${documentId}`,
    runId: `run-${documentId}`,
    documents: [
      {
        id: documentId,
        text: ESSAY,
        authorKey: `author-${documentId}`,
        groupKey,
        corpusKeys: ['lineage:exercise', 'org'],
        searchKeys: ['lineage:exercise'],
        index: true
      }
    ],
    exclusions: { referenceTexts: [], excludeQuotes: true, excludeBibliography: true, minMatchWords: 8 },
    callback: { url: 'http://api.test/internal/integrity/checks/result', token: 'token' }
  };
}

function zipOf(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const data = deflateRawSync(entry.content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(entry.content.length, 22);
    local.writeUInt16LE(name.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(entry.content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);

    locals.push(local, name, data);
    centrals.push(central, name);
    offset += local.length + name.length + data.length;
  }

  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, directory, end]);
}

describe('integrity job token', () => {
  afterEach(() => {
    delete process.env.INTEGRITY_CALLBACK_SECRET;
    vi.useRealTimers();
  });

  it('round-trips the check, organization and run it names', () => {
    process.env.INTEGRITY_CALLBACK_SECRET = 'secret';
    const token = mintIntegrityJobToken({ checkId: 'c1', organizationId: 'o1', runId: 'r1' })!;

    expect(verifyIntegrityJobToken(token)).toMatchObject({ checkId: 'c1', organizationId: 'o1', runId: 'r1' });
  });

  it('rejects a tampered, foreign-secret or expired token', () => {
    process.env.INTEGRITY_CALLBACK_SECRET = 'secret';
    const token = mintIntegrityJobToken({ checkId: 'c1', organizationId: 'o1', runId: 'r1' })!;
    const [payload, signature] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ cid: 'c2', oid: 'o1', rid: 'r1', exp: 9_999_999_999 })).toString(
      'base64url'
    );

    expect(verifyIntegrityJobToken(`${forged}.${signature}`)).toBeNull();

    process.env.INTEGRITY_CALLBACK_SECRET = 'other-secret';
    expect(verifyIntegrityJobToken(`${payload}.${signature}`)).toBeNull();

    process.env.INTEGRITY_CALLBACK_SECRET = 'secret';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    expect(verifyIntegrityJobToken(token)).toBeNull();
  });

  it('mints nothing without a secret', () => {
    expect(mintIntegrityJobToken({ checkId: 'c1', organizationId: 'o1', runId: 'r1' })).toBeNull();
  });
});

describe('integrity policy', () => {
  it('allows only the Enterprise plan', () => {
    expect(canUseIntegrity('ENTERPRISE')).toBe(true);
    expect(canUseIntegrity('EARLY_ADOPTER')).toBe(false);
    expect(canUseIntegrity('BASIC')).toBe(false);
    expect(canUseIntegrity(null)).toBe(false);
  });

  it('checks an exercise only when the organization has Originality on', () => {
    const off = resolveIntegrityExercisePolicy(DEFAULT_INTEGRITY_ORG_POLICY, null);
    const on = resolveIntegrityExercisePolicy({ ...DEFAULT_INTEGRITY_ORG_POLICY, enabled: true }, null);
    const optedOut = resolveIntegrityExercisePolicy(
      { ...DEFAULT_INTEGRITY_ORG_POLICY, enabled: true },
      {
        exerciseId: 'e1',
        enabled: false,
        studentVisibility: 'full_report',
        indexSubmissions: false,
        referenceText: null,
        draftChecksEnabled: false,
        webSourcesEnabled: null,
        processEvidenceEnabled: false,
        lastRecheckAt: null,
        dueRecheckedFor: null,
        createdAt: '',
        updatedAt: ''
      }
    );

    expect(off.enabled).toBe(false);
    expect(on.enabled).toBe(true);
    expect(optedOut).toMatchObject({ enabled: false, studentVisibility: 'full_report', indexSubmissions: false });
  });
});

describe('answer text extraction', () => {
  it('keeps paragraphs, marks block quotes and decodes entities', () => {
    const text = htmlToIntegrityText(
      '<p>First &amp; <strong>second</strong></p><blockquote><p>Quoted line</p></blockquote><p>Last&nbsp;one</p>'
    );

    expect(text).toBe('First & second\n> Quoted line\nLast one');
  });

  it('never reads an upload stored under another organization', async () => {
    const ownOrgId = '11111111-1111-4111-8111-111111111111';
    const otherOrgId = '22222222-2222-4222-8222-222222222222';
    const extracted = await extractIntegrityAnswerText(
      { type: 'FILE_UPLOAD', fileKey: `${otherOrgId}/abc-essay.pdf`, fileName: 'essay.pdf' },
      ownOrgId
    );
    const unscoped = await extractIntegrityAnswerText(
      { type: 'FILE_UPLOAD', fileKey: 'abc-essay.pdf', fileName: 'essay.pdf' },
      ownOrgId
    );

    expect(extracted).toBeNull();
    expect(unscoped).toBeNull();
  });

  it('rejects an archive that expands past the budget before parsing it', () => {
    const essay = zipOf([{ name: 'word/document.xml', content: Buffer.from(`<w:t>${ESSAY}</w:t>`) }]);
    const bomb = zipOf([{ name: 'word/document.xml', content: Buffer.alloc(8 * 1024 * 1024) }]);

    expect(bomb.length).toBeLessThan(64 * 1024);
    expect(() => assertZipExpandsWithin(essay, 1024 * 1024)).not.toThrow();
    expect(() => assertZipExpandsWithin(bomb, 1024 * 1024)).toThrow(/size limit/);
    expect(() => assertZipExpandsWithin(Buffer.from('not a zip archive at all, just text'), 1024)).toThrow();
  });
});

describe('fake integrity engine', () => {
  it('matches a copied essay inside one tenant and never across tenants', () => {
    const engine = new FakeIntegrityEngine();
    engine.check(checkRequest('org-a', 'doc-a1', 'submission-a1'));
    engine.check(checkRequest('org-b', 'doc-b1', 'submission-b1'));

    const sameTenant = engine.check(checkRequest('org-a', 'doc-a2', 'submission-a2'));
    const otherTenant = engine.check(checkRequest('org-c', 'doc-c1', 'submission-c1'));

    expect(sameTenant.result?.matches.map((match) => match.sourceDocumentId)).toEqual(['doc-a1']);
    expect(sameTenant.result?.similarityPercent).toBe(100);
    expect(otherTenant.result?.matches).toEqual([]);
    expect(otherTenant.result?.similarityPercent).toBe(0);
  });

  it('forgets a purged tenant', () => {
    const engine = new FakeIntegrityEngine();
    engine.check(checkRequest('org-a', 'doc-a1', 'submission-a1'));
    engine.purgeTenant('org-a');

    expect(engine.documentCount('org-a')).toBe(0);
  });
});

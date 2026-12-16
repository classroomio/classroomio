import type { AnswerData } from '@cio/question-types';

import { getStorageConfig } from '../../config/storage';
import { extractDocxText, extractOdtText, extractPdfText } from '../../utils/document-text';
import { getS3ObjectStream } from '../../utils/s3';
import { assertZipExpandsWithin, ZipBudgetError } from '../../utils/zip-budget';
import { readOrganizationIdFromFileKey } from '../../utils/upload';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_EXPANDED_ARCHIVE_BYTES = 64 * 1024 * 1024;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ldquo: '\u201c',
  rdquo: '\u201d',
  lsquo: '\u2018',
  rsquo: '\u2019',
  laquo: '\u00ab',
  raquo: '\u00bb',
  hellip: '\u2026',
  mdash: '\u2014',
  ndash: '\u2013'
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, body: string) => {
    if (body[0] === '#') {
      const codePoint = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);

      return Number.isFinite(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity;
    }

    return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
  });
}

/**
 * Converts rich-text answer HTML to plain text, keeping block boundaries as line breaks and a `> ` prefix
 * on block quotes so quoted passages stay recognisable.
 */
export function htmlToIntegrityText(html: string): string {
  const withBreaks = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_match, inner: string) =>
      inner
        .replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .map((line) => `> ${line.trim()}`)
        .join('\n')
        .concat('\n')
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  return decodeEntities(withBreaks)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');

  return dot === -1 ? '' : fileName.slice(dot + 1).toLowerCase();
}

async function readObject(key: string): Promise<Buffer> {
  const stream = await getS3ObjectStream(getStorageConfig().bucketDocuments, key);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    total += value.byteLength;
    if (total > MAX_FILE_BYTES) {
      await reader.cancel();
      throw new Error(`File ${key} is larger than ${MAX_FILE_BYTES} bytes`);
    }

    chunks.push(value);
  }

  return Buffer.concat(chunks);
}

async function readArchive(key: string): Promise<Buffer | null> {
  const buffer = await readObject(key);

  try {
    assertZipExpandsWithin(buffer, MAX_EXPANDED_ARCHIVE_BYTES);
  } catch (error) {
    if (error instanceof ZipBudgetError) return null;
    throw error;
  }

  return buffer;
}

async function extractFileText(
  fileKey: string,
  fileName: string,
  mimeType: string | undefined
): Promise<string | null> {
  const extension = fileExtension(fileName);
  const type = mimeType ?? '';

  if (type === 'application/pdf' || extension === 'pdf') {
    return (await extractPdfText(await readObject(fileKey))).text;
  }

  if (type.includes('wordprocessingml') || extension === 'docx') {
    const archive = await readArchive(fileKey);

    return archive ? extractDocxText(archive) : null;
  }

  if (type === 'application/vnd.oasis.opendocument.text' || extension === 'odt') {
    const archive = await readArchive(fileKey);

    return archive ? extractOdtText(archive) : null;
  }

  if (type.startsWith('text/plain') || extension === 'txt' || extension === 'md') {
    return (await readObject(fileKey)).toString('utf8');
  }

  return null;
}

export type TIntegrityAnswerText = { sourceKind: 'answer' | 'file'; text: string };

/**
 * Plain text of an answer that Originality can check: essays, short answers and PDF, DOCX, ODT or text
 * uploads. Only reads uploads stored under the submission's organization. Returns null for other question
 * types, unsupported files and files of another organization.
 */
export async function extractIntegrityAnswerText(
  answerData: AnswerData | null,
  organizationId: string
): Promise<TIntegrityAnswerText | null> {
  if (!answerData) return null;

  if (answerData.type === 'TEXTAREA') {
    const essayText = htmlToIntegrityText(answerData.text ?? '');

    return { sourceKind: 'answer', text: essayText };
  }

  if (answerData.type === 'SHORT_ANSWER') {
    const shortText = (answerData.text ?? '').trim();

    return { sourceKind: 'answer', text: shortText };
  }

  if (answerData.type === 'FILE_UPLOAD' && answerData.fileKey) {
    if (readOrganizationIdFromFileKey(answerData.fileKey) !== organizationId) return null;

    const text = await extractFileText(answerData.fileKey, answerData.fileName ?? '', answerData.mimeType);
    if (text === null) return null;

    const normalizedText = text.replace(/\r\n?/g, '\n').trim();

    return { sourceKind: 'file', text: normalizedText };
  }

  return null;
}

export function countIntegrityWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

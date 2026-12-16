import { AppError } from '@cio/utils/errors';

export async function extractPdfText(buffer: Buffer): Promise<{ text: string; pageCount: number }> {
  const pdfParse = (await import('pdf-parse')).default;
  // The pdf.js bundled in pdf-parse misreads some PDFs given a Node Buffer (Buffer#slice is a view, not a copy),
  // so it gets a plain Uint8Array; its typings still say Buffer.
  const bytes = new Uint8Array(buffer) as unknown as Buffer;
  const result = await pdfParse(bytes);

  return { text: result.text, pageCount: result.numpages };
}

export async function extractDocxText(buffer: Buffer): Promise<string> {
  const mammoth = await import('mammoth');
  const result = await mammoth.extractRawText({ buffer });

  return result.value;
}

export async function extractOdtText(buffer: Buffer): Promise<string> {
  try {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(buffer);

    const contentFile = zip.files['content.xml'];

    if (!contentFile) {
      throw new Error('content.xml not found in ODT archive');
    }

    const xml = await contentFile.async('text');
    const text = xml
      .replace(/<text:line-break[^>]*\/?>/g, '\n')
      .replace(/<\/text:p>/g, '\n')
      .replace(/<\/text:h>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return text;
  } catch {
    throw new AppError('Failed to parse ODT file', 'ODT_PARSE_ERROR', 422);
  }
}

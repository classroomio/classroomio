import type {
  TIntegrityEngineCallback,
  TIntegrityEngineCheckRequest,
  TIntegrityEngineDocument,
  TIntegrityEngineMatch,
  TIntegritySpan
} from '@cio/utils/validation/integrity';

type TStoredDocument = TIntegrityEngineDocument & { tenantId: string };

type TSentence = { start: number; end: number; key: string; words: number };

const EMPTY_FLAGS = {
  hiddenCharacters: { count: 0, positions: [] },
  homoglyphs: { count: 0, positions: [] },
  spacing: { count: 0, positions: [] }
};

function splitSentences(text: string): TSentence[] {
  const sentences: TSentence[] = [];
  const pattern = /[^.!?\n]+[.!?]?/g;

  for (const match of text.matchAll(pattern)) {
    const raw = match[0];
    const key = raw
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!key) continue;

    const start = (match.index ?? 0) + (raw.length - raw.trimStart().length);
    sentences.push({ start, end: (match.index ?? 0) + raw.trimEnd().length, key, words: key.split(' ').length });
  }

  return sentences;
}

/**
 * In-memory stand-in for the integrity engine, for tests and local development without the private
 * engine. It only finds sentences copied word for word; it is not the production matcher.
 */
export class FakeIntegrityEngine {
  private readonly documents = new Map<string, TStoredDocument>();

  private storageKey(tenantId: string, documentId: string): string {
    return `${tenantId}:${documentId}`;
  }

  /** Runs a check synchronously and returns the callback body the real engine would post. */
  check(request: TIntegrityEngineCheckRequest): TIntegrityEngineCallback {
    const candidates = [...this.documents.values()].filter((stored) => stored.tenantId === request.tenantId);
    const matches: TIntegrityEngineMatch[] = [];
    const documents = request.documents.map((document) => {
      const sentences = splitSentences(document.text).filter(
        (sentence) => sentence.words >= request.exclusions.minMatchWords
      );
      const totalWords = document.text.split(/\s+/).filter(Boolean).length;
      let matchedWords = 0;

      for (const source of candidates) {
        if (
          source.id === document.id ||
          source.groupKey === document.groupKey ||
          source.authorKey === document.authorKey
        ) {
          continue;
        }

        if (!source.corpusKeys.some((key) => document.searchKeys.includes(key))) continue;

        const sourceSentences = new Map(splitSentences(source.text).map((sentence) => [sentence.key, sentence]));
        const spans: TIntegritySpan[] = sentences.flatMap((sentence) => {
          const sourceSentence = sourceSentences.get(sentence.key);
          if (!sourceSentence) return [];

          return [
            {
              start: sentence.start,
              end: sentence.end,
              sourceStart: sourceSentence.start,
              sourceEnd: sourceSentence.end,
              words: sentence.words,
              type: 'identical' as const,
              quoted: false,
              cited: false,
              inBibliography: false
            }
          ];
        });

        if (spans.length === 0) continue;

        const words = spans.reduce((sum, span) => sum + span.words, 0);
        matchedWords = Math.max(matchedWords, words);
        matches.push({
          documentId: document.id,
          sourceDocumentId: source.id,
          matchType: 'identical',
          matchedWords: words,
          spans
        });
      }

      const similarityPercent =
        totalWords === 0 ? 0 : Math.min(100, Math.round((matchedWords / totalWords) * 1000) / 10);

      return {
        documentId: document.id,
        wordCount: totalWords,
        matchedWords: Math.min(matchedWords, totalWords),
        similarityPercent,
        excludedSpans: [],
        flags: EMPTY_FLAGS
      };
    });

    for (const document of request.documents) {
      if (document.index) {
        this.documents.set(this.storageKey(request.tenantId, document.id), { ...document, tenantId: request.tenantId });
      }
    }

    const totalWords = documents.reduce((sum, document) => sum + document.wordCount, 0);
    const totalMatched = documents.reduce((sum, document) => sum + document.matchedWords, 0);

    return {
      checkId: request.checkId,
      runId: request.runId,
      status: 'completed',
      engineVersion: 'fake-1',
      errorCode: null,
      result: {
        similarityPercent: totalWords === 0 ? 0 : Math.round((totalMatched / totalWords) * 1000) / 10,
        documents,
        matches
      },
      usage: { webQueries: 0, aiWords: 0 }
    };
  }

  deleteDocuments(tenantId: string, documentIds: string[]): void {
    for (const documentId of documentIds) {
      this.documents.delete(this.storageKey(tenantId, documentId));
    }
  }

  purgeTenant(tenantId: string): void {
    for (const [key, stored] of this.documents) {
      if (stored.tenantId === tenantId) this.documents.delete(key);
    }
  }

  documentCount(tenantId: string): number {
    return [...this.documents.values()].filter((stored) => stored.tenantId === tenantId).length;
  }
}

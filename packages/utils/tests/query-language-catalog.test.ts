import { describe, expect, it } from 'vitest';

import { canReadColumn, isJoinKey, isQueryableName, joinKeysBetween } from '../src/query-language/catalog';
import { KEYWORDS, tokenize, WRITE_KEYWORDS } from '../src/query-language/tokenizer';
import { CATALOG } from './fixtures/data-query-catalog';

const dataset = (name: string) => CATALOG.find((entry) => entry.name === name)!;

describe('CIOQL catalog helpers', () => {
  it.each(['course_id', 'title', 'position', 'progress_percent', '_private', 'a1'])('accepts the name %s', (name) => {
    expect(isQueryableName(name)).toBe(true);
  });

  it.each(['Title', '1a', 'person-id', 'café', '', 'select', 'outer', 'comment', 'set', 'all', 'window', 'filter'])(
    'refuses the name %j',
    (name) => {
      expect(isQueryableName(name)).toBe(false);
    }
  );

  it('accepts only names the tokenizer reads as one identifier', () => {
    const words = [...KEYWORDS, ...WRITE_KEYWORDS, 'RIGHT', 'OVER', 'CAST', 'NULLS', 'ROW', 'ONLY', 'FOR', 'TABLE'].map(
      (word) => word.toLowerCase()
    );

    for (const word of [...words, 'course_id', 'status', 'name', 'role']) {
      let identifier = false;
      try {
        const tokens = tokenize(word);
        identifier = tokens.length === 2 && tokens[0]!.kind === 'identifier';
      } catch {
        identifier = false;
      }

      expect(isQueryableName(word), word).toBe(identifier);
    }
  });

  it('knows the join keys, and which two datasets share', () => {
    expect(isJoinKey('course_id')).toBe(true);
    expect(isJoinKey('title')).toBe(false);
    expect(joinKeysBetween(dataset('submissions'), dataset('people'))).toEqual(['person_id']);
    expect(joinKeysBetween(dataset('courses'), dataset('people'))).toEqual([]);
  });

  it('reads id and basic columns with data:read, and pii only with data:read:pii', () => {
    const email = dataset('people').columns.find((column) => column.name === 'email')!;
    const title = dataset('courses').columns.find((column) => column.name === 'title')!;

    expect(canReadColumn(title, ['data:read'])).toBe(true);
    expect(canReadColumn(email, ['data:read'])).toBe(false);
    expect(canReadColumn(email, ['data:read', 'data:read:pii'])).toBe(true);
    expect(canReadColumn(title, [])).toBe(false);
  });
});

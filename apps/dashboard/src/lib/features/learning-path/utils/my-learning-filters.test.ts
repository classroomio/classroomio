import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MY_LEARNING_FILTERS,
  clampMyLearningSearch,
  buildMyLearningSearchParams,
  hasActiveMyLearningFilters,
  isUnfilteredMyLearning,
  mergeMyLearningSearchParams,
  parseMyLearningFilters,
  toEnrolledQuery
} from './my-learning-filters';

describe('parseMyLearningFilters', () => {
  it('defaults to every unfinished item, soonest due date first', () => {
    expect(parseMyLearningFilters(new URLSearchParams())).toEqual({
      search: '',
      status: 'all',
      sort: 'due',
      order: 'asc'
    });
  });

  it('reads valid values from the URL', () => {
    const filters = parseMyLearningFilters(
      new URLSearchParams('search=%20excel%20&status=in_progress&sort=name&order=desc')
    );

    expect(filters).toEqual({ search: 'excel', status: 'in_progress', sort: 'name', order: 'desc' });
  });

  it('gives a sort its own direction when the URL names none', () => {
    expect(parseMyLearningFilters(new URLSearchParams('sort=name')).order).toBe('asc');
    expect(parseMyLearningFilters(new URLSearchParams('sort=progress')).order).toBe('desc');
    expect(parseMyLearningFilters(new URLSearchParams('sort=due')).order).toBe('asc');
  });

  it('ignores values it does not know, including the removed completed status', () => {
    const filters = parseMyLearningFilters(new URLSearchParams('status=completed&sort=deadline&order=sideways'));

    expect(filters).toEqual(DEFAULT_MY_LEARNING_FILTERS);
  });
});

describe('buildMyLearningSearchParams', () => {
  it('leaves defaults out so a clean list has a clean URL', () => {
    expect(buildMyLearningSearchParams(DEFAULT_MY_LEARNING_FILTERS).toString()).toBe('');
    expect(buildMyLearningSearchParams({ ...DEFAULT_MY_LEARNING_FILTERS, sort: 'name', order: 'asc' }).toString()).toBe(
      'sort=name'
    );
  });

  it('round-trips through the parser', () => {
    const filters = {
      search: 'excel',
      status: 'not_started' as const,
      sort: 'enrolled' as const,
      order: 'asc' as const
    };

    expect(parseMyLearningFilters(buildMyLearningSearchParams(filters))).toEqual(filters);
  });
});

describe('mergeMyLearningSearchParams', () => {
  it('keeps unrelated params and drops cleared filters', () => {
    const merged = mergeMyLearningSearchParams(
      new URLSearchParams('status=in_progress&ref=email'),
      DEFAULT_MY_LEARNING_FILTERS
    );

    expect(merged.toString()).toBe('ref=email');
  });
});

describe('hasActiveMyLearningFilters', () => {
  it('flags a status or sort that differs from its default', () => {
    expect(hasActiveMyLearningFilters(DEFAULT_MY_LEARNING_FILTERS)).toBe(false);
    expect(hasActiveMyLearningFilters({ ...DEFAULT_MY_LEARNING_FILTERS, search: 'excel' })).toBe(false);
    expect(hasActiveMyLearningFilters({ ...DEFAULT_MY_LEARNING_FILTERS, status: 'not_started' })).toBe(true);
    expect(hasActiveMyLearningFilters({ ...DEFAULT_MY_LEARNING_FILTERS, order: 'desc' })).toBe(true);
    expect(hasActiveMyLearningFilters({ ...DEFAULT_MY_LEARNING_FILTERS, sort: 'name', order: 'asc' })).toBe(true);
  });
});

describe('isUnfilteredMyLearning', () => {
  it('treats sort as not narrowing the list', () => {
    expect(isUnfilteredMyLearning({ ...DEFAULT_MY_LEARNING_FILTERS, sort: 'name', order: 'asc' })).toBe(true);
    expect(isUnfilteredMyLearning({ ...DEFAULT_MY_LEARNING_FILTERS, search: 'x' })).toBe(false);
    expect(isUnfilteredMyLearning({ ...DEFAULT_MY_LEARNING_FILTERS, status: 'in_progress' })).toBe(false);
  });
});

describe('toEnrolledQuery', () => {
  it('asks the server for one page in the chosen order', () => {
    expect(toEnrolledQuery({ search: ' excel ', status: 'in_progress', sort: 'progress', order: 'asc' })).toEqual({
      limit: 12,
      status: 'in_progress',
      sort: 'progress',
      order: 'asc',
      search: 'excel'
    });
    expect(toEnrolledQuery(DEFAULT_MY_LEARNING_FILTERS)).not.toHaveProperty('search');
  });
});

describe('clampMyLearningSearch', () => {
  it('keeps a 200-character term and cuts a longer one to the feed limit, from typing or the URL', () => {
    const atLimit = 'a'.repeat(200);
    const overLimit = 'b'.repeat(201);

    expect(clampMyLearningSearch(`  ${atLimit}  `)).toBe(atLimit);
    expect(clampMyLearningSearch(overLimit)).toHaveLength(200);
    expect(parseMyLearningFilters(new URLSearchParams({ search: overLimit })).search).toHaveLength(200);
    expect(
      buildMyLearningSearchParams({ ...DEFAULT_MY_LEARNING_FILTERS, search: overLimit }).get('search')
    ).toHaveLength(200);
  });
});

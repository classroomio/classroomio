import { describe, expect, it } from 'vitest';

import type { QuizQuestion } from '../package/schema';
import { checkOrdering } from './answer-keys';
import type { BlockLookup, SourceBlock } from './types';

const PAGE = 'https://acme.com/docs/meters';
const OTHER = 'https://acme.com/docs/other';

function step(id: string, text: string, stepNumber: number, pageUrl: string, listId?: string): [string, SourceBlock] {
  return [id, { id, text, pageUrl, kind: 'step', stepNumber, listId, excludedByUrl: {} }];
}

function ordering(supportBlockIds: string[], orderedSteps: string[]): QuizQuestion {
  return {
    type: 'ordering',
    prompt: 'Order',
    points: 1,
    options: [],
    orderedSteps,
    supportBlockIds,
    bloom: 'remember'
  };
}

describe('checkOrdering', () => {
  it('accepts the steps of one numbered list in its order', () => {
    const steps: BlockLookup = new Map([
      step('a1', 'First.', 1, PAGE, 'list-1'),
      step('a2', 'Second.', 2, PAGE, 'list-1')
    ]);

    expect(checkOrdering(ordering(['a1', 'a2'], ['First.', 'Second.']), steps)).toBeNull();
  });

  it('rejects steps that share a step number across two lists', () => {
    const steps: BlockLookup = new Map([
      step('a1', 'First.', 1, PAGE, 'list-1'),
      step('b1', 'Second.', 1, PAGE, 'list-2')
    ]);

    expect(checkOrdering(ordering(['a1', 'b1'], ['First.', 'Second.']), steps)).toMatch(/more than one numbered list/);
  });

  it('accepts the steps of one page that name no list', () => {
    const steps: BlockLookup = new Map([step('a1', 'First.', 1, PAGE), step('a2', 'Second.', 2, PAGE)]);

    expect(checkOrdering(ordering(['a1', 'a2'], ['First.', 'Second.']), steps)).toBeNull();
  });

  it('rejects steps cited from two pages when neither names a list', () => {
    const steps: BlockLookup = new Map([step('a1', 'First.', 1, PAGE), step('b1', 'Second.', 2, OTHER)]);

    expect(checkOrdering(ordering(['a1', 'b1'], ['First.', 'Second.']), steps)).toMatch(/more than one numbered list/);
  });

  it('rejects a mix of listed and unlisted steps', () => {
    const steps: BlockLookup = new Map([step('a1', 'First.', 1, PAGE, 'list-1'), step('a2', 'Second.', 2, PAGE)]);

    expect(checkOrdering(ordering(['a1', 'a2'], ['First.', 'Second.']), steps)).toMatch(/more than one numbered list/);
  });
});

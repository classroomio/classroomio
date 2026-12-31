import { describe, expect, it } from 'vitest';

import { ZLearningPathReorder } from '../src/validation/learning-path/learning-path';

const PATH_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const OTHER_PATH_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';

describe('ZLearningPathReorder', () => {
  it('accepts a valid ordered list', () => {
    const result = ZLearningPathReorder.safeParse({
      learningPaths: [
        { id: PATH_ID, order: 0 },
        { id: OTHER_PATH_ID, order: 1 }
      ]
    });

    expect(result.success).toBe(true);
  });

  it('accepts an empty list, which clears the featured paths', () => {
    expect(ZLearningPathReorder.safeParse({ learningPaths: [] }).success).toBe(true);
  });

  it.each([
    ['a missing list', {}],
    ['a non-UUID id', { learningPaths: [{ id: 'nope', order: 0 }] }],
    ['a negative order', { learningPaths: [{ id: PATH_ID, order: -1 }] }],
    ['a fractional order', { learningPaths: [{ id: PATH_ID, order: 0.5 }] }],
    [
      'duplicate ids',
      {
        learningPaths: [
          { id: PATH_ID, order: 0 },
          { id: PATH_ID, order: 1 }
        ]
      }
    ],
    [
      'orders with a gap',
      {
        learningPaths: [
          { id: PATH_ID, order: 0 },
          { id: OTHER_PATH_ID, order: 2 }
        ]
      }
    ],
    [
      'more than four paths',
      {
        learningPaths: Array.from({ length: 5 }, (_, order) => ({
          id: `0000000${order}-0000-4000-8000-000000000000`,
          order
        }))
      }
    ]
  ])('rejects %s', (_label, payload) => {
    expect(ZLearningPathReorder.safeParse(payload).success).toBe(false);
  });
});

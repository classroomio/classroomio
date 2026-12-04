import * as z from 'zod';
import { describe, expect, it } from 'vitest';

import { ZPublicApiCourseBuildResponse, ZPublicApiRetryCourseBuildResponse } from '../src/validation/public-api';

// The public API is versioned; a change to either shape is a contract change and must be deliberate.
describe('public API course build contract', () => {
  it.each(
    Object.entries({
      ZPublicApiCourseBuildResponse,
      ZPublicApiRetryCourseBuildResponse
    })
  )('%s keeps its published response shape', (name, schema) => {
    expect(z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' })).toMatchSnapshot(name);
  });
});

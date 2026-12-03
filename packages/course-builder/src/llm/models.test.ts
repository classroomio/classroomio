import { describe, expect, it } from 'vitest';

import { DEFAULT_ROLE_MODELS, MODEL_PRICING, resolveRoleModels } from './models';

describe('resolveRoleModels', () => {
  it('keeps the defaults and lays a role override over its own role only', () => {
    const roleModels = resolveRoleModels({
      writer: { model: 'claude-sonnet-5-5' },
      sectionPlanner: { model: 'claude-sonnet-5-5', maxTokens: 64_000 }
    });

    expect(roleModels.writer).toEqual({ model: 'claude-sonnet-5-5', effort: 'high' });
    expect(roleModels.sectionPlanner).toMatchObject({ model: 'claude-sonnet-5-5', maxTokens: 64_000 });
    expect(roleModels.quiz).toEqual({ model: 'claude-haiku-5-5', effort: 'high' });
  });

  it('prices every model a role uses', () => {
    for (const roleModel of Object.values(DEFAULT_ROLE_MODELS)) {
      expect(MODEL_PRICING[roleModel.model]).toBeDefined();
    }
  });
});

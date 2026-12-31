import { describe, expect, it } from 'vitest';
import { selectTemplatePushUnits } from '@cio/utils/validation/course';

const unit = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  kind: 'lesson' as const,
  change: 'updated' as const,
  title: id,
  order: 0,
  parentId: null,
  parentTitle: null,
  editedLocally: false,
  editedAt: null,
  removedLocally: false,
  locked: false,
  submissionCount: 0,
  titleChanged: false,
  contentChanged: true,
  localesAdded: [] as string[],
  ...overrides
});

describe('selectTemplatePushUnits', () => {
  it('pushes every unit and setting a copy can still take', () => {
    const result = selectTemplatePushUnits({
      units: [unit('lesson-a'), unit('exercise-b')],
      settings: [{ key: 'certificate' } as never]
    });

    expect(result).toEqual({ unitIds: ['lesson-a', 'exercise-b'], settingKeys: ['certificate'], skippedTitles: [] });
  });

  it('leaves locked units alone and names them', () => {
    const result = selectTemplatePushUnits({
      units: [unit('lesson-a'), unit('exercise-b', { locked: true, submissionCount: 4 })],
      settings: []
    });

    expect(result.unitIds).toEqual(['lesson-a']);
    expect(result.skippedTitles).toEqual(['exercise-b']);
  });

  it('pushes nothing when every unit is locked', () => {
    const result = selectTemplatePushUnits({
      units: [unit('lesson-a', { locked: true })],
      settings: []
    });

    expect(result).toEqual({ unitIds: [], settingKeys: [], skippedTitles: ['lesson-a'] });
  });

  it('never pushes per-organization settings', () => {
    const result = selectTemplatePushUnits({
      units: [],
      settings: [{ key: 'pricing' }, { key: 'selfEnrollment' }, { key: 'description' }] as never
    });

    expect(result.settingKeys).toEqual(['description']);
  });
});

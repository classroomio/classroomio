import { describe, expect, it } from 'vitest';
import {
  ALL_SOURCES_FILTER,
  getPathMemberDueTone,
  getPathMemberSourceLabels,
  getPathRuleSourceLabel,
  isPathMemberHeldByGroup,
  toPathMemberSourceQuery,
  toPathMembersRequestQuery,
  toRuleSourceFilterValue
} from './path-people-utils';

const RULE_ID = '6f1c1c63-5d7a-4b8e-9a51-2f0c4c1e7a10';

describe('toPathMemberSourceQuery', () => {
  it('sends nothing for the all-sources value', () => {
    expect(toPathMemberSourceQuery(ALL_SOURCES_FILTER)).toEqual({});
  });

  it('sends a source kind as source', () => {
    expect(toPathMemberSourceQuery('INVITE_LINK')).toEqual({ source: 'INVITE_LINK' });
    expect(toPathMemberSourceQuery('RULE')).toEqual({ source: 'RULE' });
  });

  it('sends one group as ruleId', () => {
    expect(toPathMemberSourceQuery(toRuleSourceFilterValue(RULE_ID))).toEqual({ ruleId: RULE_ID });
  });

  it('ignores unknown values and an empty group id', () => {
    expect(toPathMemberSourceQuery('SOMETHING')).toEqual({});
    expect(toPathMemberSourceQuery(toRuleSourceFilterValue(''))).toEqual({});
  });

  it('round-trips into the request query', () => {
    const query = toPathMembersRequestQuery({
      page: 1,
      limit: 20,
      overdue: true,
      ...toPathMemberSourceQuery(toRuleSourceFilterValue(RULE_ID))
    });

    expect(query).toEqual({ page: '1', limit: '20', overdue: 'true', ruleId: RULE_ID });
  });
});

describe('getPathMemberSourceLabels', () => {
  it('labels every source kind', () => {
    const labels = getPathMemberSourceLabels([
      { source: 'DIRECT', ruleKind: null, cohortName: null },
      { source: 'INVITE_LINK', ruleKind: null, cohortName: null },
      { source: 'SELF_ENROLL', ruleKind: null, cohortName: null },
      { source: 'RULE', ruleKind: 'COHORT', cohortName: 'Spring intake' },
      { source: 'RULE', ruleKind: 'ALL_LEARNERS', cohortName: null }
    ]);

    expect(labels).toEqual([
      { key: 'learningPath.people.source.direct' },
      { key: 'learningPath.people.source.invite_link' },
      { key: 'learningPath.people.source.self_enroll' },
      { key: 'learningPath.people.source.cohort', values: { name: 'Spring intake' } },
      { key: 'learningPath.people.source.all_learners' }
    ]);
  });

  it('falls back when a cohort has no name', () => {
    expect(getPathMemberSourceLabels([{ source: 'RULE', ruleKind: 'COHORT', cohortName: null }])).toEqual([
      { key: 'learningPath.people.source.cohort_unnamed' }
    ]);
  });

  it('drops duplicates but keeps two different cohorts', () => {
    const labels = getPathMemberSourceLabels([
      { source: 'DIRECT', ruleKind: null, cohortName: null },
      { source: 'DIRECT', ruleKind: null, cohortName: null },
      { source: 'RULE', ruleKind: 'COHORT', cohortName: 'A' },
      { source: 'RULE', ruleKind: 'COHORT', cohortName: 'B' }
    ]);

    expect(labels).toHaveLength(3);
  });
});

describe('getPathRuleSourceLabel', () => {
  it('labels a cohort group and the all-learners group', () => {
    expect(getPathRuleSourceLabel({ kind: 'COHORT', cohortName: 'Ops' })).toEqual({
      key: 'learningPath.people.source.cohort',
      values: { name: 'Ops' }
    });
    expect(getPathRuleSourceLabel({ kind: 'ALL_LEARNERS', cohortName: null })).toEqual({
      key: 'learningPath.people.source.all_learners'
    });
  });
});

describe('isPathMemberHeldByGroup', () => {
  it('is true only when a group source exists', () => {
    expect(isPathMemberHeldByGroup({ sources: [] })).toBe(false);
    expect(
      isPathMemberHeldByGroup({
        sources: [{ source: 'DIRECT', ruleId: null, ruleKind: null, cohortId: null, cohortName: null }]
      })
    ).toBe(false);
    expect(
      isPathMemberHeldByGroup({
        sources: [
          { source: 'DIRECT', ruleId: null, ruleKind: null, cohortId: null, cohortName: null },
          { source: 'RULE', ruleId: RULE_ID, ruleKind: 'ALL_LEARNERS', cohortId: null, cohortName: null }
        ]
      })
    ).toBe(true);
  });
});

describe('getPathMemberDueTone', () => {
  const now = new Date('2026-12-09T12:00:00.000Z');

  it('is none without a due date', () => {
    expect(getPathMemberDueTone(null, now)).toBe('none');
    expect(getPathMemberDueTone(undefined, now)).toBe('none');
  });

  it('is upcoming more than a day out and due soon inside the last day', () => {
    expect(getPathMemberDueTone('2026-12-12T12:00:00.000Z', now)).toBe('upcoming');
    expect(getPathMemberDueTone('2026-12-09T18:00:00.000Z', now)).toBe('due_soon');
  });

  it('is overdue once the date has passed', () => {
    expect(getPathMemberDueTone('2026-12-08T12:00:00.000Z', now)).toBe('overdue');
  });
});

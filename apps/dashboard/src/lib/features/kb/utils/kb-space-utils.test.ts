import { describe, expect, it } from 'vitest';
import {
  countKbSpacePages,
  filterKbPagesForTab,
  groupKbPagesBySpace,
  kbPageAncestorTitles,
  kbPageAudienceChip,
  kbPublishToastKey,
  kbShortAge,
  kbVerificationState,
  parseKbPagesTab,
  resolveKbTemplateDestination,
  resolveNewKbPageSpaceId,
  toKbDate
} from './kb-space-utils';
import type { KbSpace } from './types';

const now = new Date('2026-12-22T12:00:00.000Z');

function makeSpace(id: string, sortOrder: number): KbSpace {
  return {
    id,
    organizationId: 'org-1',
    name: id,
    icon: null,
    visibility: 'team',
    sortOrder,
    createdBy: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z'
  };
}

describe('toKbDate', () => {
  it('parses Postgres timestamps with a short offset', () => {
    expect(toKbDate('2026-12-12 13:08:40.974+00')?.toISOString()).toBe('2026-12-12T13:08:40.974Z');
    expect(toKbDate(null)).toBeNull();
  });
});

describe('kbVerificationState', () => {
  it('reports none, verified and expired', () => {
    expect(kbVerificationState(null, now)).toEqual({ state: 'none' });
    expect(kbVerificationState('2027-01-01T00:00:00.000Z', now).state).toBe('verified');
    expect(kbVerificationState('2026-12-20T00:00:00.000Z', now).state).toBe('expired');
  });
});

describe('kbPageAudienceChip', () => {
  it('shows Draft until published, then who can read', () => {
    expect(kbPageAudienceChip('draft', 'anyone')).toBe('draft');
    expect(kbPageAudienceChip('published', 'anyone')).toBe('site');
    expect(kbPageAudienceChip('published', 'members')).toBe('members');
    expect(kbPageAudienceChip('published', 'team')).toBe('team');
    expect(kbPublishToastKey('members')).toBe('kb.publish.toast_members');
  });
});

describe('page lists', () => {
  const pages = [
    { id: 'a', title: 'A', parentId: null, spaceId: 's2', status: 'published' as const, verifiedUntil: null },
    { id: 'b', title: 'B', parentId: 'a', spaceId: 's2', status: 'draft' as const, verifiedUntil: null },
    {
      id: 'c',
      title: 'C',
      parentId: 'b',
      spaceId: 's1',
      status: 'published' as const,
      verifiedUntil: '2026-12-01T00:00:00.000Z'
    }
  ];

  it('filters tabs', () => {
    expect(parseKbPagesTab('drafts')).toBe('drafts');
    expect(parseKbPagesTab('nope')).toBe('all');
    expect(filterKbPagesForTab(pages, 'drafts', now).map((kbPage) => kbPage.id)).toEqual(['b']);
    expect(filterKbPagesForTab(pages, 'review', now).map((kbPage) => kbPage.id)).toEqual(['c']);
  });

  it('groups by space order and builds the parent path', () => {
    const groups = groupKbPagesBySpace(pages, [makeSpace('s1', 0), makeSpace('s2', 1), makeSpace('s3', 2)]);
    expect(groups.map((group) => group.space.id)).toEqual(['s1', 's2']);

    const byId = new Map(pages.map((kbPage) => [kbPage.id, kbPage]));
    expect(kbPageAncestorTitles(pages[2], byId)).toEqual(['A', 'B']);
  });

  it('formats a compact age', () => {
    expect(kbShortAge('2026-12-22T11:55:00.000Z', now)).toBe('5m');
    expect(kbShortAge('2026-12-22T09:00:00.000Z', now)).toBe('3h');
    expect(kbShortAge('2026-12-18T12:00:00.000Z', now)).toBe('4d');
  });
});

describe('countKbSpacePages', () => {
  it('counts pages per space and skips pages outside a space', () => {
    const counts = countKbSpacePages([
      { spaceId: 'help' },
      { spaceId: 'help' },
      { spaceId: 'team' },
      { spaceId: null }
    ]);

    expect(counts.get('help')).toBe(2);
    expect(counts.get('team')).toBe(1);
    expect(counts.size).toBe(2);
  });
});

describe('resolveNewKbPageSpaceId', () => {
  const kbPages = [
    { id: 'private-page', spaceId: null },
    { id: 'handbook-page', spaceId: 'handbook' },
    { id: 'guides-page', spaceId: 'guides' },
    { id: 'gone-space-page', spaceId: 'deleted-space' }
  ];
  const spaceIds = ['guides', 'handbook'];

  it('uses the open page space', () => {
    expect(resolveNewKbPageSpaceId(kbPages, spaceIds, ['handbook-page', 'guides-page'])).toBe('handbook');
  });

  it('skips private pages and unknown spaces to find a recent page in a space', () => {
    expect(resolveNewKbPageSpaceId(kbPages, spaceIds, [null, 'private-page', 'gone-space-page', 'handbook-page'])).toBe(
      'handbook'
    );
  });

  it('falls back to the first space, then to none', () => {
    expect(resolveNewKbPageSpaceId(kbPages, spaceIds, ['private-page'])).toBe('guides');
    expect(resolveNewKbPageSpaceId(kbPages, [], ['handbook-page'])).toBeNull();
  });
});

describe('resolveKbTemplateDestination', () => {
  const team = { id: 'team-space', visibility: 'team' as const };
  const members = { id: 'members-space', visibility: 'members' as const };
  const helpCenter = { id: 'help-center', visibility: 'anyone' as const };
  const spaces = [helpCenter, members, team];

  it('keeps the destination the user last picked', () => {
    expect(resolveKbTemplateDestination({ spaces, lastPicked: 'members-space', recentSpaceId: 'team-space' })).toBe(
      'members-space'
    );
    expect(resolveKbTemplateDestination({ spaces, lastPicked: 'private', recentSpaceId: 'team-space' })).toBe(
      'private'
    );
  });

  it('falls back to the current or last opened space when nothing was picked', () => {
    expect(resolveKbTemplateDestination({ spaces, lastPicked: null, recentSpaceId: 'members-space' })).toBe(
      'members-space'
    );
  });

  it('ignores a picked space that no longer exists', () => {
    expect(resolveKbTemplateDestination({ spaces, lastPicked: 'deleted-space', recentSpaceId: 'team-space' })).toBe(
      'team-space'
    );
  });

  it('never defaults to a public help-center space', () => {
    expect(resolveKbTemplateDestination({ spaces, lastPicked: 'help-center', recentSpaceId: 'help-center' })).toBe(
      'team-space'
    );
  });

  it('uses the first team-only space, else Private', () => {
    expect(resolveKbTemplateDestination({ spaces, lastPicked: null, recentSpaceId: null })).toBe('team-space');
    expect(resolveKbTemplateDestination({ spaces: [helpCenter], lastPicked: null, recentSpaceId: null })).toBe(
      'private'
    );
    expect(resolveKbTemplateDestination({ spaces: [], lastPicked: null, recentSpaceId: null })).toBe('private');
  });
});

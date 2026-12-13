import { describe, expect, it } from 'vitest';

import { getRemainingTeamSeats, getTeamSeatUsage, hasFreeTeamSeat } from './team-seats-utils';

describe('getTeamSeatUsage', () => {
  it('counts the listed team once it has loaded', () => {
    expect(getTeamSeatUsage({ used: 2, limit: 5 }, 3)).toEqual({ used: 3, limit: 5 });
  });

  it('falls back to the cached usage before the team list loads', () => {
    expect(getTeamSeatUsage({ used: 2, limit: 5 }, 0)).toEqual({ used: 2, limit: 5 });
  });

  it('keeps an unlimited plan unlimited', () => {
    expect(getTeamSeatUsage({ used: 4, limit: null }, 6)).toEqual({ used: 6, limit: null });
  });

  it('returns null when the org has no cached usage', () => {
    expect(getTeamSeatUsage(undefined, 3)).toBeNull();
  });
});

describe('hasFreeTeamSeat', () => {
  it('is true below the limit and false at or above it', () => {
    expect(hasFreeTeamSeat({ used: 4, limit: 5 })).toBe(true);
    expect(hasFreeTeamSeat({ used: 5, limit: 5 })).toBe(false);
    expect(hasFreeTeamSeat({ used: 6, limit: 5 })).toBe(false);
  });

  it('is always true without a limit', () => {
    expect(hasFreeTeamSeat({ used: 500, limit: null })).toBe(true);
  });
});

describe('getRemainingTeamSeats', () => {
  it('counts down the free seats', () => {
    expect(getRemainingTeamSeats({ used: 3, limit: 5 })).toBe(2);
  });

  it('never goes below zero when the team is over the limit', () => {
    expect(getRemainingTeamSeats({ used: 7, limit: 5 })).toBe(0);
  });

  it('returns null on an unlimited plan', () => {
    expect(getRemainingTeamSeats({ used: 7, limit: null })).toBeNull();
  });
});

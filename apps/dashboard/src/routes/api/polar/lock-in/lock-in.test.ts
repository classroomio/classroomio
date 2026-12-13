import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ checkoutsCreate: vi.fn() }));

vi.mock('@polar-sh/sdk', () => ({
  Polar: class {
    checkouts = { create: mocks.checkoutsCreate };
  }
}));
vi.mock('$app/environment', () => ({ dev: false }));

import { GET } from './+server';

describe('GET /api/polar/lock-in', () => {
  it('sends visitors to pricing with a notice and never opens a checkout', async () => {
    const response = await GET();

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('https://classroomio.com/pricing?checkout=unavailable');
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });
});

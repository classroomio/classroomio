import { describe, expect, it } from 'vitest';
import { summarizePlanForLog } from './org-plan-utils';

const planRow = {
  id: 25,
  orgId: 'org_1',
  planName: 'EARLY_ADOPTER',
  isActive: true,
  subscriptionId: 'sub_1',
  deactivatedAt: null,
  triggeredBy: 2519,
  payload: {
    id: 'sub_1',
    customer: {
      email: 'person@example.com',
      name: 'Jane Doe',
      billing_name: 'Jane Co',
      billing_address: { line1: '1 Example Street', city: 'Paris' }
    },
    user: { email: 'person@example.com', public_name: 'J' }
  }
};

describe('summarizePlanForLog', () => {
  it('keeps the plan identifiers', () => {
    expect(summarizePlanForLog(planRow)).toEqual({
      id: 25,
      orgId: 'org_1',
      planName: 'EARLY_ADOPTER',
      isActive: true,
      subscriptionId: 'sub_1'
    });
  });

  it('drops the Polar payload and every customer detail in it', () => {
    const logged = JSON.stringify(summarizePlanForLog(planRow));

    expect(logged).not.toContain('person@example.com');
    expect(logged).not.toContain('Jane');
    expect(logged).not.toContain('Example Street');
    expect(logged).not.toContain('payload');
  });

  it('returns null when there is no plan row', () => {
    expect(summarizePlanForLog(null)).toBeNull();
    expect(summarizePlanForLog(undefined)).toBeNull();
    expect(summarizePlanForLog('plan')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { isFreePriceHidden, resolveFreeLabel } from './free-price';

describe('free price', () => {
  it('hides the price only when the academy turned it on', () => {
    expect(isFreePriceHidden({ customization: { catalog: { hideFreePrice: true } } })).toBe(true);
    expect(isFreePriceHidden({ customization: { catalog: { hideFreePrice: false } } })).toBe(false);
    expect(isFreePriceHidden({ customization: {} })).toBe(false);
    expect(isFreePriceHidden(null)).toBe(false);
  });

  it('returns an empty label when hidden and the translated label otherwise', () => {
    expect(resolveFreeLabel({ customization: { catalog: { hideFreePrice: true } } }, 'Gratis')).toBe('');
    expect(resolveFreeLabel({ customization: {} }, 'Gratis')).toBe('Gratis');
  });
});

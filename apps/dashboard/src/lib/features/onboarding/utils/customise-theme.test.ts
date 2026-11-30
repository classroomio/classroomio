import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCustomiseHandoff, readCustomiseHandoff, writeCustomiseHandoff } from './customise-theme';

describe('customise checkout handoff', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key)
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('round-trips a valid draft', () => {
    writeCustomiseHandoff({ orgName: 'Northbeam Academy', brandColour: 'blue', theme: 'quartz' });

    expect(readCustomiseHandoff()).toEqual({ orgName: 'Northbeam Academy', brandColour: 'blue', theme: 'quartz' });
  });

  it('keeps the colour and theme when the name is still being edited', () => {
    writeCustomiseHandoff({ orgName: '', brandColour: '#123abc', theme: 'quartz' });

    expect(readCustomiseHandoff()).toEqual({ orgName: '', brandColour: '#123abc', theme: 'quartz' });
  });

  it('returns null for an unknown theme', () => {
    sessionStorage.setItem(
      'onboarding-customise-handoff',
      JSON.stringify({ orgName: 'Northbeam Academy', brandColour: 'blue', landingTheme: 'missing' })
    );

    expect(readCustomiseHandoff()).toBeNull();
  });

  it('returns null once cleared', () => {
    writeCustomiseHandoff({ orgName: 'Northbeam Academy', brandColour: 'blue', theme: 'quartz' });
    clearCustomiseHandoff();

    expect(readCustomiseHandoff()).toBeNull();
  });
});

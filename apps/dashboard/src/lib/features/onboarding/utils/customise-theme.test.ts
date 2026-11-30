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
    writeCustomiseHandoff({ orgName: 'Northbeam Academy', brandColour: 'blue', theme: 'quartz', logo: null });

    expect(readCustomiseHandoff()).toEqual({
      orgName: 'Northbeam Academy',
      brandColour: 'blue',
      theme: 'quartz',
      logo: null
    });
  });

  it('keeps the colour and theme when the name is still being edited', () => {
    writeCustomiseHandoff({ orgName: '', brandColour: '#123abc', theme: 'quartz', logo: null });

    expect(readCustomiseHandoff()).toEqual({ orgName: '', brandColour: '#123abc', theme: 'quartz', logo: null });
  });

  it('keeps an uploaded logo URL across checkout', () => {
    const logo = 'https://assets.cdn.clsrio.com/images/northbeam-logo.png';
    writeCustomiseHandoff({ orgName: 'Northbeam Academy', brandColour: 'blue', theme: 'quartz', logo });

    expect(readCustomiseHandoff()?.logo).toBe(logo);
  });

  it('keeps a removed logo across checkout', () => {
    writeCustomiseHandoff({ orgName: 'Northbeam Academy', brandColour: 'blue', theme: 'quartz', logo: '' });

    expect(readCustomiseHandoff()?.logo).toBe('');
  });

  it('treats a draft stashed without a logo as an unchanged logo', () => {
    sessionStorage.setItem(
      'onboarding-customise-handoff',
      JSON.stringify({ orgName: 'Northbeam Academy', brandColour: 'blue', landingTheme: 'quartz' })
    );

    expect(readCustomiseHandoff()?.logo).toBeNull();
  });

  it('returns null for a logo that is not an http URL', () => {
    writeCustomiseHandoff({
      orgName: 'Northbeam Academy',
      brandColour: 'blue',
      theme: 'quartz',
      logo: 'blob:https://app.classroomio.com/0b6c1d0e'
    });

    expect(readCustomiseHandoff()).toBeNull();
  });

  it('returns null for an unknown theme', () => {
    sessionStorage.setItem(
      'onboarding-customise-handoff',
      JSON.stringify({ orgName: 'Northbeam Academy', brandColour: 'blue', landingTheme: 'missing' })
    );

    expect(readCustomiseHandoff()).toBeNull();
  });

  it('returns null once cleared', () => {
    writeCustomiseHandoff({ orgName: 'Northbeam Academy', brandColour: 'blue', theme: 'quartz', logo: null });
    clearCustomiseHandoff();

    expect(readCustomiseHandoff()).toBeNull();
  });
});

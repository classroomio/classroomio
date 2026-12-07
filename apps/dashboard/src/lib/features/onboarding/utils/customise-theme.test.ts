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
    writeCustomiseHandoff({
      orgId: 'org-1',
      orgName: 'Northbeam Academy',
      brandColour: 'blue',
      theme: 'quartz',
      logo: null
    });

    expect(readCustomiseHandoff('org-1')).toEqual({
      orgId: 'org-1',
      orgName: 'Northbeam Academy',
      brandColour: 'blue',
      theme: 'quartz',
      logo: null
    });
  });

  it('keeps the colour and theme when the name is still being edited', () => {
    writeCustomiseHandoff({ orgId: 'org-1', orgName: '', brandColour: '#123abc', theme: 'quartz', logo: null });

    expect(readCustomiseHandoff('org-1')).toEqual({
      orgId: 'org-1',
      orgName: '',
      brandColour: '#123abc',
      theme: 'quartz',
      logo: null
    });
  });

  it('keeps an uploaded logo URL across checkout', () => {
    const logo = 'https://assets.cdn.clsrio.com/images/northbeam-logo.png';
    writeCustomiseHandoff({ orgId: 'org-1', orgName: 'Northbeam Academy', brandColour: 'blue', theme: 'quartz', logo });

    expect(readCustomiseHandoff('org-1')?.logo).toBe(logo);
  });

  it('keeps a removed logo across checkout', () => {
    writeCustomiseHandoff({
      orgId: 'org-1',
      orgName: 'Northbeam Academy',
      brandColour: 'blue',
      theme: 'quartz',
      logo: ''
    });

    expect(readCustomiseHandoff('org-1')?.logo).toBe('');
  });

  it('treats a draft stashed without a logo as an unchanged logo', () => {
    sessionStorage.setItem(
      'onboarding-customise-handoff',
      JSON.stringify({ orgId: 'org-1', orgName: 'Northbeam Academy', brandColour: 'blue', landingTheme: 'quartz' })
    );

    expect(readCustomiseHandoff('org-1')?.logo).toBeNull();
  });

  it('ignores a draft stashed for another workspace', () => {
    writeCustomiseHandoff({
      orgId: 'org-1',
      orgName: 'Northbeam Academy',
      brandColour: 'blue',
      theme: 'quartz',
      logo: null
    });

    expect(readCustomiseHandoff('org-2')).toBeNull();
  });

  it('returns null for a logo that is not an http URL', () => {
    writeCustomiseHandoff({
      orgId: 'org-1',
      orgName: 'Northbeam Academy',
      brandColour: 'blue',
      theme: 'quartz',
      logo: 'blob:https://app.classroomio.com/0b6c1d0e'
    });

    expect(readCustomiseHandoff('org-1')).toBeNull();
  });

  it('returns null for an unknown theme', () => {
    sessionStorage.setItem(
      'onboarding-customise-handoff',
      JSON.stringify({ orgId: 'org-1', orgName: 'Northbeam Academy', brandColour: 'blue', landingTheme: 'missing' })
    );

    expect(readCustomiseHandoff('org-1')).toBeNull();
  });

  it('returns null once cleared', () => {
    writeCustomiseHandoff({
      orgId: 'org-1',
      orgName: 'Northbeam Academy',
      brandColour: 'blue',
      theme: 'quartz',
      logo: null
    });
    clearCustomiseHandoff();

    expect(readCustomiseHandoff('org-1')).toBeNull();
  });
});

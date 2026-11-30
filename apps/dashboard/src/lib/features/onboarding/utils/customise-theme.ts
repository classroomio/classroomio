import * as z from 'zod';
import { ZOnboardingCustomise } from '@cio/utils/validation/onboarding';
import type { LandingPageThemeKey } from '$features/org/utils/landing-page';
import type { CustomiseHandoff } from './types';

const THEME_THUMBNAIL_BASE = 'https://assets.cdn.clsrio.com/templates';
const HANDOFF_STORAGE_KEY = 'onboarding-customise-handoff';
const ZCustomiseHandoff = ZOnboardingCustomise.extend({
  orgName: z.string(),
  logo: z
    .union([z.literal(''), z.url({ protocol: /^https?$/ })])
    .nullable()
    .default(null)
});

export function themeThumbnailUrl(theme: LandingPageThemeKey): string {
  return `${THEME_THUMBNAIL_BASE}/${theme}.png`;
}

/** Stashes the Customise draft in sessionStorage so it survives the checkout redirect. */
export function writeCustomiseHandoff(handoff: CustomiseHandoff) {
  try {
    const stored = {
      orgName: handoff.orgName,
      brandColour: handoff.brandColour,
      landingTheme: handoff.theme,
      logo: handoff.logo
    };
    sessionStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    return;
  }
}

/**
 * Reads the draft stashed before checkout. The name comes back as typed, even when it would fail final validation.
 * Returns null when there is none or its colour, theme or logo URL no longer validates.
 */
export function readCustomiseHandoff(): CustomiseHandoff | null {
  try {
    const raw = sessionStorage.getItem(HANDOFF_STORAGE_KEY);
    if (!raw) return null;

    const parsed = ZCustomiseHandoff.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;

    return {
      orgName: parsed.data.orgName,
      brandColour: parsed.data.brandColour,
      theme: parsed.data.landingTheme,
      logo: parsed.data.logo
    };
  } catch {
    return null;
  }
}

export function clearCustomiseHandoff() {
  try {
    sessionStorage.removeItem(HANDOFF_STORAGE_KEY);
  } catch {
    return;
  }
}

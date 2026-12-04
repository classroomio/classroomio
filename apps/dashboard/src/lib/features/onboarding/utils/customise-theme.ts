import * as z from 'zod';
import { ZOnboardingCustomise } from '@cio/utils/validation/onboarding';
import type { LandingPageThemeKey } from '$features/org/utils/landing-page';
import type { CustomiseHandoff } from './types';

const THEME_THUMBNAIL_BASE = 'https://assets.cdn.clsrio.com/templates';
const HANDOFF_STORAGE_KEY = 'onboarding-customise-handoff';
const ZCustomiseHandoff = ZOnboardingCustomise.extend({
  orgId: z.string(),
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
      orgId: handoff.orgId,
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
 * Reads the draft stashed before checkout, when it belongs to the workspace being customised. The name comes back
 * as typed, even when it would fail final validation. Returns null when there is none, when it names another
 * workspace, or when its colour, theme or logo URL no longer validates.
 */
export function readCustomiseHandoff(orgId: string): CustomiseHandoff | null {
  try {
    const raw = sessionStorage.getItem(HANDOFF_STORAGE_KEY);
    if (!raw) return null;

    const parsed = ZCustomiseHandoff.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.orgId !== orgId) return null;

    return {
      orgId: parsed.data.orgId,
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

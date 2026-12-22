import { normalizeLandingPageSettings } from '$features/org/utils/landing-page';
import type { TKbSiteSettings } from '@cio/utils/validation/kb';
import { resolveKbSiteTheme } from './kb-site-utils';

/** Reads the landing page settings the help center shares with the academy site: its theme and footer. */
export function resolveKbSiteChrome(landingpage: unknown, settings: TKbSiteSettings) {
  const landingSettings = normalizeLandingPageSettings(landingpage);

  return {
    theme: resolveKbSiteTheme(settings, landingSettings.theme),
    landingTheme: landingSettings.theme,
    footer: landingSettings.footer
  };
}

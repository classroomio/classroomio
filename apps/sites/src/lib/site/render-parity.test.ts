import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import {
  BoldLandingPage,
  ClassicLandingPage,
  CorporateLandingPage,
  EditorialLandingPage,
  MinimalLandingPage,
  QuartzLandingPage,
  SaasLandingPage,
  StudioLandingPage,
  TechLandingPage,
  TerminalLandingPage,
  VibrantLandingPage,
  mockOrgLandingPageProps
} from '@cio/ui/custom/org-landing-page';
import { SitePage } from '@cio/ui/custom/site-builder';
import { convertLandingPageToSite } from '@cio/utils/site-builder';
import type { SiteRenderData } from '@cio/ui/custom/site-builder';

const LEGACY_PAGES = {
  minimal: MinimalLandingPage,
  bold: BoldLandingPage,
  classic: ClassicLandingPage,
  saas: SaasLandingPage,
  tech: TechLandingPage,
  studio: StudioLandingPage,
  corporate: CorporateLandingPage,
  terminal: TerminalLandingPage,
  editorial: EditorialLandingPage,
  quartz: QuartzLandingPage,
  vibrant: VibrantLandingPage
} as const;

const HTML_ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

function toText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39);/g, (entity) => HTML_ENTITIES[entity])
    .replace(/\s+/g, ' ');
}

const landingPage = {
  hero: mockOrgLandingPageProps.hero,
  navItems: mockOrgLandingPageProps.navItems,
  footer: mockOrgLandingPageProps.footer,
  embed: { ...mockOrgLandingPageProps.embed!, enabled: true },
  links: { ...mockOrgLandingPageProps.links!, enabled: true },
  callout: { ...mockOrgLandingPageProps.callout!, enabled: true }
};

describe.each(Object.entries(LEGACY_PAGES))('landing page render parity, %s theme', (theme, LegacyPage) => {
  const courses = mockOrgLandingPageProps.courses;
  const converted = convertLandingPageToSite({
    name: mockOrgLandingPageProps.orgName,
    avatarUrl: mockOrgLandingPageProps.logoUrl ?? null,
    landingpage: { ...landingPage, theme }
  });
  const data: SiteRenderData = { 'home-courses': { courses, hasMore: false } };

  const legacyText = toText(
    render(LegacyPage, { props: { ...mockOrgLandingPageProps, ...landingPage, courses, disableCourseLinks: true } })
      .body
  );
  const siteText = toText(
    render(SitePage, {
      props: {
        document: converted.homeDocument,
        chrome: converted.chrome,
        theme: converted.theme,
        data,
        orgName: mockOrgLandingPageProps.orgName,
        logoUrl: mockOrgLandingPageProps.logoUrl
      }
    }).body
  );

  const sharedStrings = [
    landingPage.hero.heading,
    landingPage.hero.primaryAction.label,
    ...courses.map((course) => course.title),
    landingPage.callout?.heading,
    landingPage.callout?.action?.label
  ].filter((text): text is string => Boolean(text));

  it('renders the text the legacy theme rendered from the landing page', () => {
    const rendered = sharedStrings.filter((text) => legacyText.includes(text));
    const missing = rendered.filter((text) => !siteText.includes(text));

    expect(rendered).toContain(landingPage.hero.heading);
    expect(rendered).toContain(courses[0].title);

    expect(missing).toEqual([]);
  });

  it('keeps the hero, courses and callout in the legacy order', () => {
    const order = (text: string) =>
      [landingPage.hero.heading, courses[0].title, landingPage.callout?.heading ?? '']
        .map((needle) => text.indexOf(needle))
        .filter((index) => index >= 0);

    expect(order(siteText)).toEqual([...order(siteText)].sort((a, b) => a - b));
    expect(order(siteText).length).toBe(order(legacyText).length);
  });
});

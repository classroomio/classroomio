import { describe, expect, it } from 'vitest';
import { resolveKbSiteLandingLink } from '$features/kb/utils/kb-site-utils';
import { t } from '$lib/utils/functions/translations';
import {
  buildOrgLandingPageProps,
  createDefaultFooterConfig,
  normalizeLandingPageSettings,
  resolveHelpSiteNavItem,
  resolveLandingChrome
} from './landing-page';

const helpSite = { name: 'Support Hub', href: '/support' };

describe('resolveKbSiteLandingLink', () => {
  const settings = { address: { path: 'support', name: 'Support Hub' } };
  const spaces = [
    { id: 'public', visibility: 'anyone' },
    { id: 'members', visibility: 'members' }
  ];

  it('links to the help site address when a page sits in an Anyone space', () => {
    const pages = [{ spaceId: 'members' }, { spaceId: 'public' }];

    expect(resolveKbSiteLandingLink({ settings, pages, spaces })).toEqual(helpSite);
  });

  it.each([
    ['no pages', []],
    ['only members-only pages', [{ spaceId: 'members' }]],
    ['only pages outside any space', [{ spaceId: null }]]
  ])('returns null with %s', (_label, pages) => {
    expect(resolveKbSiteLandingLink({ settings, pages, spaces })).toBeNull();
  });
});

describe('resolveHelpSiteNavItem', () => {
  it("uses the help site's name by default", () => {
    expect(resolveHelpSiteNavItem(undefined, helpSite)).toEqual({ label: 'Support Hub', href: '/support' });
  });

  it("uses the academy's label when it renamed the link", () => {
    expect(resolveHelpSiteNavItem({ enabled: true, label: 'Docs' }, helpSite)).toEqual({
      label: 'Docs',
      href: '/support'
    });
  });

  it('falls back to the translated help center name when the help site has none', () => {
    const item = resolveHelpSiteNavItem(undefined, { name: null, href: '/help' });

    expect(item).toEqual({ label: t.get('kb.site.help_center'), href: '/help' });
  });

  it('returns null when the academy hid the link or there is no public help site', () => {
    expect(resolveHelpSiteNavItem({ enabled: false, label: '' }, helpSite)).toBeNull();
    expect(resolveHelpSiteNavItem(undefined, null)).toBeNull();
  });
});

describe('resolveLandingChrome', () => {
  const landing = {
    navItems: [{ label: 'Courses', href: '/courses' }],
    footer: createDefaultFooterConfig()
  };

  it('adds the help site link last in the nav and first in the footer bottom links', () => {
    const { navItems, footer } = resolveLandingChrome(landing, helpSite);

    expect(navItems.at(-1)).toEqual({ label: 'Support Hub', href: '/support' });
    expect(footer.bottom?.links[0]).toMatchObject({ label: 'Support Hub', href: '/support' });
    expect(footer.bottom?.links).toHaveLength(4);
  });

  it('leaves the nav and footer alone without a public help site or when hidden', () => {
    const withoutSite = resolveLandingChrome(landing, null);
    const hidden = resolveLandingChrome({ ...landing, helpSiteLink: { enabled: false, label: '' } }, helpSite);

    for (const chrome of [withoutSite, hidden]) {
      expect(chrome.navItems.some((navItem) => navItem.href === '/support')).toBe(false);
      expect(chrome.footer).toBe(landing.footer);
    }
  });

  it('does not add a second link when the academy already links to the help site', () => {
    const footer = createDefaultFooterConfig();
    footer.columns = [{ id: 'col', heading: 'Help', links: [{ id: 'l', label: 'FAQ', href: '/support/faq' }] }];
    const chrome = resolveLandingChrome({ navItems: [{ label: 'Help', href: '/support' }], footer }, helpSite);

    expect(chrome.navItems.filter((navItem) => navItem.href === '/support')).toHaveLength(1);
    expect(chrome.footer).toBe(footer);
  });

  it('treats a full URL or a footer button to the help site as an existing link', () => {
    const footer = createDefaultFooterConfig();
    footer.columns = [
      { id: 'col', heading: '', links: [], cta: { label: 'Get help', href: 'https://academy.test/support?ref=1' } }
    ];
    const chrome = resolveLandingChrome(
      { navItems: [{ label: 'Help', href: 'https://academy.test/support' }], footer },
      helpSite
    );

    expect(chrome.navItems).toHaveLength(2);
    expect(chrome.footer).toBe(footer);
  });
});

describe('help site link settings', () => {
  it('keeps the saved show and label choice through normalization', () => {
    const settings = normalizeLandingPageSettings({
      theme: 'bold',
      hero: { heading: 'Hi', subheading: 'There', primaryAction: { label: 'Go', href: '/lms' } },
      navItems: [],
      helpSiteLink: { enabled: false, label: '  Docs  ' }
    });

    expect(settings.helpSiteLink).toEqual({ enabled: false, label: 'Docs' });
  });

  it('puts the link in the landing page props', () => {
    const org = { name: 'Acme', avatarUrl: '', landingpage: {} } as never;
    const props = buildOrgLandingPageProps(org, {}, { helpSite });

    expect(props.navItems.at(-1)).toEqual({ label: 'Support Hub', href: '/support' });
    expect(props.footer.bottom?.links[0]?.href).toBe('/support');
  });
});

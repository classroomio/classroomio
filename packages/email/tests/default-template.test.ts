import { describe, expect, it } from 'vitest';

import { buildEmailBranding } from '../src/core/branding';
import { getDefaultTemplate } from '../src/templates';

const FRENCH_FOOTER = {
  rightsReserved: 'Tous droits réservés.',
  website: 'Site web',
  terms: 'Conditions',
  privacy: 'Confidentialité',
  poweredBy: 'Propulsé par ClassroomIO'
};

function getFooter(rendered: string): string {
  return rendered.slice(rendered.indexOf('class="footer"'));
}

describe('getDefaultTemplate', () => {
  it('uses system-owned English footer copy by default', () => {
    const rendered = getDefaultTemplate('<p>System email</p>');

    expect(rendered).toContain('All rights reserved.');
    expect(rendered).toContain('Website');
  });

  it('accepts localized footer copy for student emails', () => {
    const rendered = getDefaultTemplate('<p>Courriel étudiant</p>', undefined, 'fr', FRENCH_FOOTER);

    expect(rendered).toContain('Tous droits réservés.');
    expect(rendered).toContain('Site web');
  });

  it('keeps the ClassroomIO footer on platform emails without branding', () => {
    const footer = getFooter(getDefaultTemplate('<p>Reset your password</p>'));
    const year = new Date().getFullYear();

    expect(footer).toContain(`ClassroomIO ${year}. All rights reserved.`);
    expect(footer).toContain('href="https://classroomio.com"');
    expect(footer).toContain('https://classroomio.com/tos');
    expect(footer).toContain('https://classroomio.com/privacy');
    expect(footer).not.toContain('Powered by ClassroomIO');
  });

  it('shows Powered by ClassroomIO on org emails whose plan cannot remove branding', () => {
    const footer = getFooter(getDefaultTemplate('<p>Hi</p>', { orgName: 'Acme Academy', canRemoveBranding: false }));
    const year = new Date().getFullYear();

    expect(footer).toContain(`Acme Academy ${year}. All rights reserved.`);
    expect(footer).toContain('href="https://classroomio.com?utm_source=email"');
    expect(footer).toContain('Powered by ClassroomIO');
    expect(footer).toContain('https://classroomio.com/tos');
    expect(footer).toContain('https://classroomio.com/privacy');
    expect(footer).not.toContain(`ClassroomIO ${year}.`);
  });

  it('shows Powered by ClassroomIO when the org branding does not say it can be removed', () => {
    const footer = getFooter(getDefaultTemplate('<p>Hi</p>', { orgName: 'Acme Academy' }));

    expect(footer).toContain('Powered by ClassroomIO');
  });

  it('localizes the Powered by line', () => {
    const footer = getFooter(
      getDefaultTemplate('<p>Salut</p>', { orgName: 'Acme', canRemoveBranding: false }, 'fr', FRENCH_FOOTER)
    );

    expect(footer).toContain('Propulsé par ClassroomIO');
  });

  it('removes all ClassroomIO branding from org emails whose plan allows it', () => {
    const footer = getFooter(getDefaultTemplate('<p>Hi</p>', { orgName: 'Acme & Co', canRemoveBranding: true }));
    const year = new Date().getFullYear();

    expect(footer).toContain(`Acme &amp; Co ${year}. All rights reserved.`);
    expect(footer).not.toContain('ClassroomIO');
    expect(footer).not.toContain('classroomio.com');
  });

  it('shows only the year line when a branding-free org has no name', () => {
    const footer = getFooter(getDefaultTemplate('<p>Hi</p>', { canRemoveBranding: true }));
    const year = new Date().getFullYear();

    expect(footer).toContain(`${year}. All rights reserved.`);
    expect(footer).not.toContain('ClassroomIO');
    expect(footer).not.toContain('classroomio.com');
  });
});

describe('buildEmailBranding', () => {
  it('passes canRemoveBranding through with the org fields', () => {
    expect(buildEmailBranding({ name: 'Acme', theme: 'rose', canRemoveBranding: true })).toEqual({
      orgName: 'Acme',
      logoUrl: undefined,
      themeColor: '#e11d48',
      canRemoveBranding: true
    });
  });

  it('returns branding when only canRemoveBranding is set', () => {
    expect(buildEmailBranding({ canRemoveBranding: false })).toEqual({
      orgName: undefined,
      logoUrl: undefined,
      themeColor: undefined,
      canRemoveBranding: false
    });
  });

  it('returns undefined when no org field or flag is set', () => {
    expect(buildEmailBranding({ name: ' ' })).toBeUndefined();
    expect(buildEmailBranding(undefined)).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';

import { certificateRequestedEmail } from '../src/emails/certificate-requested';

const baseFields = {
  orgName: 'Academy',
  courseName: 'Intro <b>Course</b>',
  studentFullname: 'Sam Student',
  actionUrl: 'https://app.example.com/org/academy?upgrade=true'
};

const { render } = certificateRequestedEmail.template;

describe('certificateRequestedEmail', () => {
  it('asks a Free plan org to upgrade', () => {
    const rendered = render({ ...baseFields, reason: 'PLAN' });

    expect(rendered).toContain('Sam Student');
    expect(rendered).toContain("not included in <strong>Academy</strong>'s Free plan");
    expect(rendered).toContain('Upgrade to enable certificates');
    expect(rendered).toContain('href="https://app.example.com/org/academy?upgrade=true"');
  });

  it('asks a paid org to turn certificates on for the course', () => {
    const rendered = render({
      ...baseFields,
      reason: 'DISABLED',
      actionUrl: 'https://app.example.com/courses/c-1/certificates?tab=settings'
    });

    expect(rendered).toContain('Certificates are turned off for this course.');
    expect(rendered).toContain('Enable certificates on this course');
    expect(rendered).not.toContain('Free plan');
  });

  it('escapes the course and student names', () => {
    const rendered = render({ ...baseFields, reason: 'PLAN' });

    expect(rendered).toContain('Intro &lt;b&gt;Course&lt;/b&gt;');
    expect(rendered).not.toContain('Intro <b>Course</b>');
  });

  it('escapes quotes in the action link', () => {
    const rendered = render({
      ...baseFields,
      reason: 'PLAN',
      actionUrl: 'https://app.example.com/org/a"b?upgrade=true'
    });

    expect(rendered).toContain('href="https://app.example.com/org/a&quot;b?upgrade=true"');
    expect(rendered).not.toContain('org/a"b');
  });
});

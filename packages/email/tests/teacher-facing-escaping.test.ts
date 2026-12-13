import { describe, expect, it } from 'vitest';

import { teacherStudentBuyRequestEmail } from '../src/emails/teacher-student-buy-request';
import { getDefaultTemplate } from '../src/templates';

const payload = '<img src=x onerror=alert(1)>';

describe('teacher-facing emails escape student-supplied text', () => {
  it('escapes the buy request name, email and course name', () => {
    const html = teacherStudentBuyRequestEmail.template.render({
      courseName: payload,
      studentEmail: 'a@example.com',
      studentFullname: payload,
      courseUrl: 'https://example.com/c',
      autoEnrollUrl: 'https://example.com/e',
      branding: { orgName: 'Acme' }
    } as never);

    expect(html).not.toContain(payload);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('drops a non-https or attribute-breaking logo url from the masthead', () => {
    const insecure = getDefaultTemplate('x', { orgName: 'Acme', logoUrl: 'http://example.com/l.png' } as never);
    const breaking = getDefaultTemplate('x', {
      orgName: 'Acme',
      logoUrl: 'https://example.com/l.png" onerror="x'
    } as never);

    expect(insecure).not.toContain('http://example.com/l.png');
    expect(breaking).not.toContain('" onerror="x');
  });
});

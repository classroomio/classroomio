import { describe, expect, it } from 'vitest';

import { learningPathCourseDueEmail } from '../src/emails/learning-path-course-due';

type SubjectFields = { courseName: string; daysUntilDue: number };

function resolveSubject(fields: SubjectFields, context?: { locale?: 'en' | 'fr' }): string {
  return (learningPathCourseDueEmail.template.subject as (input: SubjectFields, ctx?: typeof context) => string)(
    fields,
    context
  );
}

describe('learningPathCourseDueEmail subject', () => {
  it('reads as due before the due date', () => {
    expect(resolveSubject({ courseName: 'Safety basics', daysUntilDue: 7 }, { locale: 'en' })).toBe(
      'Safety basics — This course is due in 7 days.'
    );
  });

  it('reads as overdue once the due date passed', () => {
    expect(resolveSubject({ courseName: 'Safety basics', daysUntilDue: -3 }, { locale: 'en' })).toBe(
      'Safety basics — This course is overdue.'
    );
  });

  it('localizes the due line', () => {
    expect(resolveSubject({ courseName: 'Sécurité', daysUntilDue: 0 }, { locale: 'fr' })).toBe(
      'Sécurité — Ce cours est en retard.'
    );
  });
});

import type { DataQueryDataset } from '../../src/query-language/catalog';

const id = (name: string) => ({ name, type: 'uuid' as const, class: 'id' as const });
const basic = (name: string, type: 'text' | 'integer' | 'numeric' | 'boolean' | 'timestamp') => ({
  name,
  type,
  class: 'basic' as const
});
const pii = (name: string) => ({ name, type: 'text' as const, class: 'pii' as const });

/** The v1 datasets' shape, plus two more to exercise joins. */
export const CATALOG: DataQueryDataset[] = [
  {
    name: 'courses',
    view: 'courses',
    anchors: { course: 'course_id' },
    columns: [
      id('course_id'),
      basic('title', 'text'),
      basic('slug', 'text'),
      basic('status', 'text'),
      basic('is_published', 'boolean'),
      basic('is_private', 'boolean'),
      basic('cost', 'numeric'),
      basic('currency', 'text'),
      basic('created_at', 'timestamp')
    ]
  },
  {
    name: 'people',
    view: 'people',
    anchors: { member: 'person_id' },
    columns: [
      id('person_id'),
      basic('role', 'text'),
      basic('status', 'text'),
      basic('joined_at', 'timestamp'),
      basic('last_active_at', 'timestamp'),
      pii('name'),
      pii('email'),
      pii('avatar_url')
    ]
  },
  {
    name: 'submissions',
    view: 'submissions',
    anchors: { course: 'course_id', member: 'person_id' },
    columns: [
      id('submission_id'),
      id('course_id'),
      id('exercise_id'),
      id('person_id'),
      basic('status', 'text'),
      basic('score', 'integer'),
      basic('submitted_at', 'timestamp'),
      basic('updated_at', 'timestamp')
    ]
  },
  {
    name: 'enrollments',
    view: 'enrollments',
    anchors: { course: 'course_id', member: 'person_id' },
    columns: [
      id('course_id'),
      id('person_id'),
      basic('role', 'text'),
      basic('enrolled_at', 'timestamp'),
      basic('completed_at', 'timestamp')
    ]
  },
  {
    name: 'lessons',
    view: 'lessons',
    anchors: { course: 'course_id' },
    columns: [id('lesson_id'), id('course_id'), id('section_id'), basic('title', 'text'), basic('position', 'integer')]
  }
];

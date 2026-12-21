import * as z from 'zod';
import { describe, expect, it } from 'vitest';

import {
  formatMigrationPackageIssues,
  ZMigrationConvertedPackage,
  ZMigrationPackage
} from '../src/validation/migration/package';

type TSchema = typeof ZMigrationPackage | typeof ZMigrationConvertedPackage;

const image = (url = 'https://cdn.example.com/a.png') => ({ url, kind: 'image' });

const buildPackage = () => ({
  formatVersion: 1,
  source: { system: 'moodle', label: 'Moodle 4.1' },
  courses: [
    {
      sourceId: 'c1',
      title: 'Safety basics',
      description: '',
      slug: 'safety-basics',
      tags: ['Safety'],
      bannerImage: image(),
      sections: [{ sourceId: 's1', title: 'Week 1', order: 1 }],
      lessons: [
        {
          sourceId: 'l1',
          sectionSourceId: 's1',
          title: 'Welcome',
          order: 1,
          blocks: [
            { type: 'note', html: '<p>Hello</p>' },
            { type: 'video', link: 'https://www.youtube.com/watch?v=abc' },
            { type: 'video', media: { url: 'https://cdn.example.com/a.mp4', kind: 'video', sourceId: 'm1' } },
            {
              type: 'document',
              name: 'Handbook.pdf',
              media: { url: 'https://cdn.example.com/a.pdf', kind: 'document' }
            },
            { type: 'image', media: image(), alt: 'Diagram', fit: 'contain' },
            { type: 'flashcards', cards: [{ id: 'a', question: 'PPE?', answer: 'Protective equipment' }] }
          ]
        }
      ],
      exercises: [
        {
          sourceId: 'e1',
          sectionSourceId: 's1',
          lessonSourceId: 'l1',
          title: 'Quiz',
          order: 1,
          questions: [
            {
              sourceId: 'q1',
              question: 'Wear a helmet?',
              points: 1,
              options: [
                { label: 'Yes', isCorrect: true },
                { label: 'No', isCorrect: false }
              ]
            }
          ]
        }
      ]
    }
  ],
  students: [{ sourceId: 'u1', email: 'ada@example.com', name: 'Ada', enrollments: [{ courseSourceId: 'c1' }] }],
  skipped: [{ kind: 'forum', reason: 'Forums are not supported', courseSourceId: 'c1', sourceId: 'f1' }]
});

type TPackage = ReturnType<typeof buildPackage>;
type TCourse = TPackage['courses'][number];

const issuesFor = (value: unknown, schema: TSchema = ZMigrationPackage) => {
  const result = schema.safeParse(value);

  return result.success ? [] : formatMigrationPackageIssues(result.error);
};

const withPackage = (change: (pkg: TPackage) => void) => {
  const pkg = buildPackage();
  change(pkg);

  return pkg;
};

const lessonBlocks = (pkg: TPackage) => pkg.courses[0]!.lessons[0]!.blocks as unknown[];

const expectIssue = (value: unknown, path: string, schema?: TSchema) =>
  expect(issuesFor(value, schema).map((issue) => issue.path)).toContain(path);

const collectKeys = (value: unknown, keys = new Set<string>()): Set<string> => {
  if (Array.isArray(value)) value.forEach((item) => collectKeys(item, keys));
  else if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      if (key === 'properties' && entry && typeof entry === 'object') {
        Object.keys(entry).forEach((name) => keys.add(name));
      }
      collectKeys(entry, keys);
    }
  }

  return keys;
};

describe('migration package schema', () => {
  it('accepts a package using every block type, with students and skipped items', () => {
    expect(issuesFor(buildPackage())).toEqual([]);
  });

  it('accepts a minimal package and defaults students and skipped to empty', () => {
    const parsed = ZMigrationPackage.parse({ formatVersion: 1, source: { system: 'canvas' }, courses: [] });

    expect(parsed.students).toEqual([]);
    expect(parsed.skipped).toEqual([]);
  });

  it('has no lesson session date or call link anywhere in the schema', () => {
    const keys = collectKeys(z.toJSONSchema(ZMigrationConvertedPackage, { io: 'input' }));

    expect(keys.has('blocks')).toBe(true);
    for (const forbidden of ['lessonAt', 'lesson_at', 'callUrl', 'call_url']) {
      expect(keys.has(forbidden)).toBe(false);
    }
  });

  it('rejects a lesson that carries a session date or a call link', () => {
    const pkg = withPackage((value) => {
      Object.assign(value.courses[0]!.lessons[0]!, {
        lessonAt: '2026-12-20T10:00:00Z',
        callUrl: 'https://meet.example.com/x'
      });
    });

    expectIssue(pkg, 'courses[0].lessons[0]');
    expect(issuesFor(pkg)[0]!.message).toMatch(/lessonAt|callUrl/);
  });

  it('rejects any other unknown field', () => {
    expectIssue(
      withPackage((value) => Object.assign(value.courses[0]!, { isFeatured: true })),
      'courses[0]'
    );
  });

  it('rejects another format version', () => {
    expectIssue({ ...buildPackage(), formatVersion: 2 }, 'formatVersion');
  });

  it('reserves the upload source system for files still being analyzed', () => {
    expectIssue({ ...buildPackage(), source: { system: ' upload ' } }, 'source.system');
  });

  describe('media', () => {
    const archiveImage = (archivePath: string) => ({ archivePath, kind: 'image' });

    it('allows archive paths only in converted packages', () => {
      const pkg = withPackage((value) => {
        lessonBlocks(value)[4] = { type: 'image', media: archiveImage('files/ab/abcdef') };
      });

      expectIssue(pkg, 'courses[0].lessons[0].blocks[4].media.url');
      expect(issuesFor(pkg, ZMigrationConvertedPackage)).toEqual([]);
    });

    it('rejects archive paths that leave the archive', () => {
      for (const path of ['../etc/passwd', '/etc/passwd', 'files\\a.png', 'a/../../b']) {
        const pkg = withPackage((value) => {
          lessonBlocks(value)[4] = { type: 'image', media: archiveImage(path) };
        });

        expectIssue(pkg, 'courses[0].lessons[0].blocks[4].media.archivePath', ZMigrationConvertedPackage);
      }
    });

    it('requires https media URLs', () => {
      const pkg = withPackage((value) => {
        lessonBlocks(value)[4] = { type: 'image', media: image('http://cdn.example.com/a.png') };
      });

      expectIssue(pkg, 'courses[0].lessons[0].blocks[4].media.url');
    });

    it('requires media of the kind the block shows', () => {
      const pkg = withPackage((value) => {
        lessonBlocks(value)[4] = { type: 'image', media: { url: 'https://cdn.example.com/a.mp4', kind: 'video' } };
      });

      expectIssue(pkg, 'courses[0].lessons[0].blocks[4].media');
    });

    it('rejects a malformed sha256', () => {
      const pkg = withPackage((value) => {
        lessonBlocks(value)[4] = { type: 'image', media: { ...image(), sha256: 'ABC' } };
      });

      expectIssue(pkg, 'courses[0].lessons[0].blocks[4].media.sha256');
    });

    it('rejects one media sourceId pointing at two files', () => {
      const pkg = withPackage((value) => {
        lessonBlocks(value)[4] = {
          type: 'image',
          media: { url: 'https://cdn.example.com/other.png', kind: 'image', sourceId: 'm1' }
        };
        lessonBlocks(value)[2] = {
          type: 'video',
          media: { url: 'https://cdn.example.com/a.mp4', kind: 'video', sourceId: 'm1' }
        };
      });

      expectIssue(pkg, 'courses[0].lessons[0].blocks[4].media.sourceId');
    });
  });

  describe('blocks', () => {
    it('rejects video links that are not https or use a blocked scheme', () => {
      for (const link of ['http://youtube.com/watch?v=abc', 'javascript:alert(1)']) {
        const pkg = withPackage((value) => {
          lessonBlocks(value)[1] = { type: 'video', link };
        });

        expectIssue(pkg, 'courses[0].lessons[0].blocks[1].link');
      }
    });

    it('requires a video to have exactly one of link or media', () => {
      const both = withPackage((value) => {
        lessonBlocks(value)[1] = {
          type: 'video',
          link: 'https://youtube.com/watch?v=abc',
          media: { url: 'https://cdn.example.com/a.mp4', kind: 'video' }
        };
      });
      const neither = withPackage((value) => {
        lessonBlocks(value)[1] = { type: 'video' };
      });

      expectIssue(both, 'courses[0].lessons[0].blocks[1].link');
      expectIssue(neither, 'courses[0].lessons[0].blocks[1].link');
    });

    it('rejects an unknown block type', () => {
      const pkg = withPackage((value) => {
        lessonBlocks(value)[0] = { type: 'h5p', html: '' };
      });

      expectIssue(pkg, 'courses[0].lessons[0].blocks[0].type');
    });

    it('applies the flashcards block rules', () => {
      const pkg = withPackage((value) => {
        lessonBlocks(value)[5] = { type: 'flashcards', cards: [] };
      });

      expectIssue(pkg, 'courses[0].lessons[0].blocks[5].cards');
    });

    it('rejects duplicate card ids and unknown fields on cards and options', () => {
      expectIssue(
        withPackage((value) => {
          lessonBlocks(value)[5] = {
            type: 'flashcards',
            cards: [
              { id: 'a', question: 'One?', answer: '1' },
              { id: 'a', question: 'Two?', answer: '2' }
            ]
          };
        }),
        'courses[0].lessons[0].blocks[5].cards'
      );
      expectIssue(
        withPackage((value) => {
          lessonBlocks(value)[5] = { type: 'flashcards', cards: [{ id: 'a', question: 'Q?', answer: 'A', extra: 1 }] };
        }),
        'courses[0].lessons[0].blocks[5].cards[0]'
      );
      expectIssue(
        withPackage((value) => {
          (value.courses[0]!.exercises[0]!.questions[0]!.options[0] as Record<string, unknown>).extra = 1;
        }),
        'courses[0].exercises[0].questions[0].options[0]'
      );
    });

    it('rejects a block sourceId that looks like a generated block id', () => {
      expectIssue(
        withPackage((value) => {
          lessonBlocks(value)[0] = { type: 'note', html: '<p>Hi</p>', sourceId: 'l1#3' };
        }),
        'courses[0].lessons[0].blocks[0].sourceId'
      );
      expect(
        issuesFor(
          withPackage((value) => {
            lessonBlocks(value)[0] = { type: 'note', html: '<p>Hi</p>', sourceId: 'other#3' };
          })
        )
      ).toEqual([]);
    });
  });

  describe('course fields', () => {
    it('rejects a malformed slug', () => {
      expectIssue(
        withPackage((value) => {
          value.courses[0]!.slug = 'Safety Basics';
        }),
        'courses[0].slug'
      );
    });

    it('rejects duplicate tags, ignoring case', () => {
      expectIssue(
        withPackage((value) => {
          value.courses[0]!.tags = ['Safety', 'safety'];
        }),
        'courses[0].tags[1]'
      );
    });
  });

  describe('ids and references', () => {
    const secondCourse = (change: (course: TCourse) => void = () => {}) => {
      const course = structuredClone(buildPackage().courses[0]!);
      course.sourceId = 'c2';
      course.sections[0]!.sourceId = 's2';
      course.lessons[0]!.sourceId = 'l2';
      course.lessons[0]!.sectionSourceId = 's2';
      course.exercises[0]!.sourceId = 'e2';
      course.exercises[0]!.sectionSourceId = 's2';
      course.exercises[0]!.lessonSourceId = 'l2';
      course.exercises[0]!.questions[0]!.sourceId = 'q2';
      change(course);

      return course;
    };

    it('accepts a second course with its own ids', () => {
      expect(issuesFor(withPackage((value) => value.courses.push(secondCourse())))).toEqual([]);
    });

    it('rejects a duplicate course sourceId', () => {
      const pkg = withPackage((value) => value.courses.push(secondCourse((course) => (course.sourceId = 'c1'))));

      expectIssue(pkg, 'courses[1].sourceId');
    });

    it('rejects a lesson sourceId reused in another course', () => {
      const pkg = withPackage((value) =>
        value.courses.push(secondCourse((course) => (course.lessons[0]!.sourceId = 'l1')))
      );

      expectIssue(pkg, 'courses[1].lessons[0].sourceId');
    });

    it('rejects a duplicate question sourceId', () => {
      const pkg = withPackage((value) =>
        value.courses.push(secondCourse((course) => (course.exercises[0]!.questions[0]!.sourceId = 'q1')))
      );

      expectIssue(pkg, 'courses[1].exercises[0].questions[0].sourceId');
    });

    it('rejects a lesson in a section that does not exist', () => {
      expectIssue(
        withPackage((value) => {
          value.courses[0]!.lessons[0]!.sectionSourceId = 'missing';
        }),
        'courses[0].lessons[0].sectionSourceId'
      );
    });

    it('rejects an exercise on a lesson that does not exist', () => {
      expectIssue(
        withPackage((value) => {
          value.courses[0]!.exercises[0]!.lessonSourceId = 'missing';
        }),
        'courses[0].exercises[0].lessonSourceId'
      );
    });

    it('rejects an exercise whose section is not its lesson section', () => {
      const pkg = withPackage((value) => {
        value.courses[0]!.sections.push({ sourceId: 's9', title: 'Week 2', order: 2 });
        value.courses[0]!.exercises[0]!.sectionSourceId = 's9';
      });

      expectIssue(pkg, 'courses[0].exercises[0].sectionSourceId');
    });

    it('rejects top-level orders that are not 1, 2, 3', () => {
      expectIssue(
        withPackage((value) => {
          value.courses[0]!.sections[0]!.order = 2;
        }),
        'courses[0].sections'
      );
    });

    it('rejects top-level items numbered separately instead of as one sequence', () => {
      const pkg = withPackage((value) => {
        const course = value.courses[0]!;
        course.lessons[0]!.sectionSourceId = undefined as unknown as string;
        course.lessons[0]!.order = 2;
        course.exercises[0]!.sectionSourceId = undefined as unknown as string;
        course.exercises[0]!.lessonSourceId = undefined as unknown as string;
        course.exercises[0]!.order = 1;
      });

      expectIssue(pkg, 'courses[0].sections');
    });

    it('rejects an order above the limit', () => {
      expectIssue(
        withPackage((value) => {
          value.courses[0]!.lessons[0]!.order = 100_001;
        }),
        'courses[0].lessons[0].order'
      );
    });

    it('rejects two lessons with the same order in one section', () => {
      const pkg = withPackage((value) => {
        value.courses[0]!.lessons.push({ ...value.courses[0]!.lessons[0]!, sourceId: 'l9', blocks: [] });
      });

      expectIssue(pkg, 'courses[0].lessons[1].order');
    });
  });

  describe('students', () => {
    const student = (email: string, courseSourceId = 'c1') => ({
      sourceId: `u-${email}`,
      email,
      enrollments: [{ courseSourceId }]
    });

    it('rejects an invalid email', () => {
      expectIssue(
        withPackage((value) => value.students.push(student('not-an-email'))),
        'students[1].email'
      );
    });

    it('rejects a duplicate email, ignoring case', () => {
      expectIssue(
        withPackage((value) => value.students.push(student('ADA@example.com'))),
        'students[1].email'
      );
    });

    it('rejects an enrollment in a course that is not in the package', () => {
      expectIssue(
        withPackage((value) => value.students.push(student('bo@example.com', 'missing'))),
        'students[1].enrollments[0].courseSourceId'
      );
    });

    it('rejects a duplicate enrollment', () => {
      const pkg = withPackage((value) => value.students[0]!.enrollments.push({ courseSourceId: 'c1' }));

      expectIssue(pkg, 'students[0].enrollments[1].courseSourceId');
    });

    it('rejects a duplicate student sourceId', () => {
      const pkg = withPackage((value) => value.students.push({ ...student('bo@example.com'), sourceId: 'u1' }));

      expectIssue(pkg, 'students[1].sourceId');
    });
  });

  it('formats issue paths with array indexes', () => {
    const pkg = withPackage((value) => {
      lessonBlocks(value)[4] = { type: 'image', media: image('http://cdn.example.com/a.png') };
    });

    expect(issuesFor(pkg)).toContainEqual({
      path: 'courses[0].lessons[0].blocks[4].media.url',
      message: expect.any(String)
    });
  });
});

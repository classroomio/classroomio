import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { openMigrationArchive } from '@cio/core/services/migration/archive';
import { convertMigrationExport, MigrationConversionError } from '@cio/core/services/migration/converters/index';
import { QUESTION_TYPE_IDS as Q } from '@cio/question-types';
import { ZMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { moodleBackup, moodleEntry, moodleQuestion, type TMoodleFileSpec } from './fixtures/moodle-backup';
import { zip } from './fixtures/migration-archives';

const FIXTURES = join(__dirname, 'fixtures', 'migration');

async function convertFile(filePath: string, format: 'zip' | 'tar_gz' = 'zip') {
  const archive = await openMigrationArchive(filePath, format);
  const files = {
    paths: archive.files,
    async readBytes(path: string, maxBytes: number) {
      const file = await archive.extract(path, maxBytes);
      try {
        return await readFile(file.filePath);
      } finally {
        await file.dispose();
      }
    }
  };
  try {
    return ZMigrationConvertedPackage.parse(await convertMigrationExport(files));
  } finally {
    await archive.close();
  }
}

const file = (name: string, data: string): TMoodleFileSpec => ({
  contextId: '900',
  component: 'mod_page',
  fileArea: 'content',
  itemId: '11',
  path: '/',
  name,
  data: Buffer.from(data)
});

const multichoice = (id: string, text: string, single: boolean) =>
  moodleQuestion({
    id,
    qtype: 'multichoice',
    text,
    name: `Choice ${id}`,
    answers: [
      { id: `${id}1`, text: 'A', fraction: single ? 0 : 100 },
      { id: `${id}2`, text: 'B', fraction: 100 },
      { id: `${id}3`, text: 'C', fraction: single ? 0 : 100 }
    ],
    extra: `<multichoice><single>${single ? 1 : 0}</single></multichoice>`
  });

describe('Moodle backup converter', () => {
  let dir = '';
  const convertZip = async (entries: Array<{ name: string; data: Buffer }>) => {
    const filePath = join(dir, `${Math.random().toString(36).slice(2)}.zip`);
    await writeFile(filePath, zip(entries));
    return convertFile(filePath);
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'moodle-converter-test-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('converts sections, pages, labels, links, files, books and unsupported activities into a course', async () => {
    const image = file('diagram.png', 'png-bytes');
    const document = { ...file('notes.pdf', '%PDF-1.4'), itemId: '14', component: 'mod_resource' };
    const pkg = await convertZip(
      moodleBackup({
        fullname: 'Moodle tour',
        summary: 'Welcome',
        sections: [
          {
            id: '1',
            number: 1,
            name: 'Getting started',
            summary: 'Read $@PAGEVIEWBYID*12@$',
            sequence: ['11', '12', '13', '14', '15', '16', '17']
          },
          { id: '2', number: 2, name: 'More', sequence: [] }
        ],
        activities: [
          {
            moduleId: '11',
            sectionId: '1',
            name: 'page',
            title: 'Welcome page',
            contextId: '900',
            body: '<content>&lt;p&gt;Hello &lt;img src="@@PLUGINFILE@@/diagram.png" alt="Diagram" /&gt;&lt;/p&gt;</content>'
          },
          {
            moduleId: '12',
            sectionId: '1',
            name: 'label',
            title: 'A note',
            body: '<intro>&lt;p&gt;Remember this&lt;/p&gt;</intro>'
          },
          {
            moduleId: '13',
            sectionId: '1',
            name: 'url',
            title: 'Watch',
            body: '<externalurl>https://www.youtube.com/watch?v=dQw4w9WgXcQ</externalurl><intro>&lt;p&gt;Video&lt;/p&gt;</intro>'
          },
          { moduleId: '14', sectionId: '1', name: 'resource', title: 'Notes', contextId: '900' },
          {
            moduleId: '15',
            sectionId: '1',
            name: 'book',
            title: 'Handbook',
            body: '<customtitles>0</customtitles><chapters><chapter id="51"><pagenum>1</pagenum><title>First</title><subchapter>0</subchapter><content>&lt;p&gt;Chapter one&lt;/p&gt;</content><hidden>0</hidden></chapter><chapter id="52"><pagenum>2</pagenum><title>Second</title><subchapter>1</subchapter><content>&lt;p&gt;Chapter two&lt;/p&gt;</content><hidden>1</hidden></chapter></chapters>'
          },
          { moduleId: '16', sectionId: '1', name: 'forum', title: 'Questions' },
          { moduleId: '17', sectionId: '1', name: 'page', title: 'Hidden page', visible: false }
        ],
        files: [image, document],
        users: true
      })
    );

    expect(pkg.source).toEqual({ system: 'moodle', label: 'Moodle tour' });
    expect(pkg.courses).toHaveLength(1);
    const course = pkg.courses[0]!;
    expect(course.sections.map((section) => section.title)).toEqual(['Getting started', 'More']);
    expect(course.lessons.map((lesson) => lesson.title)).toEqual([
      'Getting started',
      'Welcome page',
      'A note',
      'Watch',
      'Notes',
      'Handbook',
      'Hidden page'
    ]);
    expect(course.lessons.find((lesson) => lesson.title === 'Welcome page')?.blocks).toEqual(
      expect.arrayContaining([
        { type: 'note', html: '<p>Hello </p>', sourceId: expect.any(String) },
        {
          type: 'image',
          media: expect.objectContaining({
            archivePath: expect.stringContaining('files/'),
            kind: 'image',
            fileName: 'diagram.png'
          }),
          alt: 'Diagram',
          sourceId: expect.any(String)
        }
      ])
    );
    expect(course.lessons.find((lesson) => lesson.title === 'Notes')?.blocks).toEqual([
      expect.objectContaining({ type: 'document', name: 'notes.pdf' })
    ]);
    expect(course.lessons.find((lesson) => lesson.title === 'Watch')?.blocks).toEqual([
      expect.objectContaining({ type: 'note', html: '<p>Video</p>' }),
      { type: 'video', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', sourceId: expect.any(String) }
    ]);
    expect(course.lessons.find((lesson) => lesson.title === 'Handbook')?.blocks).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'note', html: '<h2>First</h2><p>Chapter one</p>' })])
    );
    expect(course.lessons.find((lesson) => lesson.title === 'Hidden page')?.released).toBe(false);
    expect(pkg.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'discussion', title: 'Questions' }),
        expect.objectContaining({ kind: 'chapter', title: 'Second' })
      ])
    );
    expect(pkg.warnings).toEqual(expect.arrayContaining([expect.stringContaining('Moodle link(s) left in the text')]));
    expect(pkg.warnings).toEqual(expect.arrayContaining([expect.stringContaining('The backup includes user data')]));
  });

  it('converts Moodle 2.x quiz questions and expands a random question into its category pool', async () => {
    const questions =
      `<question_category id="20"><parent>0</parent><questions>` +
      multichoice('31', 'Pick B', true) +
      moodleQuestion({
        id: '32',
        qtype: 'truefalse',
        text: 'The sky is blue',
        extra: '<truefalse><trueanswer>32a</trueanswer></truefalse>',
        answers: [
          { id: '32a', text: 'True', fraction: 100 },
          { id: '32b', text: 'False', fraction: 0 }
        ]
      }) +
      moodleQuestion({ id: '33', qtype: 'essay', text: 'Explain the sky' }) +
      moodleQuestion({
        id: '34',
        qtype: 'random',
        text: '1',
        hidden: true
      }) +
      moodleQuestion({ id: '35', qtype: 'description', text: 'Instructions only' }) +
      `</questions></question_category>` +
      `<question_category id="21"><parent>20</parent><questions>` +
      moodleQuestion({
        id: '36',
        qtype: 'shortanswer',
        text: 'Capital of France ___',
        answers: [{ id: '36a', text: 'Paris', fraction: 100 }]
      }) +
      `</questions></question_category>`;
    const quizBody =
      '<intro>&lt;p&gt;Answer all&lt;/p&gt;</intro><questions>31,32,33,34</questions><question_instances>' +
      '<question_instance><id>1</id><slot>1</slot><question>31</question><maxmark>2</maxmark></question_instance>' +
      '<question_instance><id>2</id><slot>2</slot><question>32</question><maxmark>1</maxmark></question_instance>' +
      '<question_instance><id>3</id><slot>3</slot><question>33</question><maxmark>4</maxmark></question_instance>' +
      '<question_instance><id>4</id><slot>4</slot><question>34</question><maxmark>1</maxmark></question_instance>' +
      '</question_instances>';
    const pkg = await convertZip(
      moodleBackup({
        fullname: 'Quiz course',
        sections: [{ id: '1', number: 1, name: 'Quiz', sequence: ['11'] }],
        activities: [{ moduleId: '11', sectionId: '1', name: 'quiz', title: 'Quiz', body: quizBody }],
        questions
      })
    );

    const exercise = pkg.courses[0]!.exercises[0]!;
    expect(exercise.description).toBe('<p>Answer all</p>');
    expect(
      exercise.questions.map((question) => ({
        question: question.question,
        type: question.questionTypeId,
        points: question.points
      }))
    ).toEqual([
      { question: 'Pick B', type: Q.RADIO, points: 2 },
      { question: 'The sky is blue', type: Q.TRUE_FALSE, points: 1 },
      { question: 'Explain the sky', type: Q.TEXTAREA, points: 4 },
      { question: 'Capital of France ___', type: Q.FILL_BLANK, points: 1 }
    ]);
    expect(exercise.questions[1]?.settings).toEqual({ correctValue: true });
    expect(exercise.questions[3]?.settings).toEqual({ acceptedAnswers: 'Paris' });
    expect(pkg.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'question_selection',
          reason: expect.stringContaining('Students get all 4 question(s)')
        })
      ])
    );
  });

  it('uses the selected ready version of Moodle 4.x bank entries and keeps their ids on re-import', async () => {
    const old = moodleQuestion({ id: '51', qtype: 'essay', text: 'Old question' });
    const ready = moodleQuestion({ id: '52', qtype: 'essay', text: 'Current question' });
    const draft = moodleQuestion({ id: '53', qtype: 'essay', text: 'Draft question' });
    const questions =
      `<question_category id="30"><parent>0</parent><question_bank_entries>` +
      moodleEntry('50', [
        { version: 1, status: 'draft', question: old },
        { version: 2, status: 'ready', question: ready },
        { version: 3, status: 'draft', question: draft }
      ]) +
      moodleEntry('55', [
        {
          version: 1,
          question: moodleQuestion({
            id: '54',
            qtype: 'multichoice',
            text: 'Pick A',
            answers: [
              { id: '54a', text: 'A', fraction: 100 },
              { id: '54b', text: 'B', fraction: 0 }
            ],
            extra: '<multichoice><single>1</single></multichoice>'
          })
        }
      ]) +
      `</question_bank_entries></question_category>`;
    const quizBody =
      '<question_instances>' +
      '<question_instance><slot>1</slot><maxmark>3</maxmark><question_reference><questionbankentryid>50</questionbankentryid><version>2</version></question_reference></question_instance>' +
      '<question_instance><slot>2</slot><maxmark>1</maxmark><question_set_reference><filtercondition>{"filter":{"category":{"values":["30"],"filteroptions":{"includesubcategories":false}}}}</filtercondition></question_set_reference></question_instance>' +
      '</question_instances>';
    const entries = moodleBackup({
      siteHash: 'site-one',
      fullname: 'Banked quiz',
      sections: [{ id: '1', number: 1, name: 'Quiz', sequence: ['11'] }],
      activities: [{ moduleId: '11', sectionId: '1', name: 'quiz', title: 'Banked quiz', body: quizBody }],
      questions
    });

    const first = await convertZip(entries);
    const questionsOfFirst = first.courses[0]!.exercises[0]!.questions;
    expect(questionsOfFirst.map((question) => question.question)).toEqual(['Current question', 'Pick A']);
    expect(questionsOfFirst.map((question) => question.sourceId)).toEqual([
      'site-one/course-7/activity-11/q-50',
      'site-one/course-7/activity-11/q-55'
    ]);

    const second = await convertZip(entries);
    expect(second.courses[0]!.exercises[0]!.questions.map((question) => question.sourceId)).toEqual(
      questionsOfFirst.map((question) => question.sourceId)
    );
    expect(second.skipped).toEqual([
      expect.objectContaining({
        kind: 'question_selection',
        reason: expect.stringContaining('Students get all 2 question(s)')
      })
    ]);
  });

  it('refuses a Moodle 1.9 backup with instructions to restore it on Moodle 2 or later', async () => {
    await expect(
      convertZip([{ name: 'moodle.xml', data: Buffer.from('<MOODLE VERSION="1.9"><COURSE /></MOODLE>') }])
    ).rejects.toMatchObject({
      code: 'UNSUPPORTED_FORMAT',
      message: expect.stringContaining('Moodle 1.9 backup')
    } satisfies Partial<MigrationConversionError>);
  });

  it.each(['moodle-4.5-course.zip', 'moodle-4.5-course.tar.gz'])(
    'converts an actual Moodle 4.5 backup made in Docker: %s',
    async (name) => {
      const format = name.endsWith('tar.gz') ? 'tar_gz' : 'zip';
      const pkg = await convertFile(join(FIXTURES, name), format);
      expect(pkg.source.system).toBe('moodle');
      const course = pkg.courses[0]!;
      expect(course.title).toBeTruthy();
      expect(course.lessons.some((lesson) => lesson.blocks.length > 0)).toBe(true);
    }
  );
});

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { openMigrationArchive } from '@cio/core/services/migration/archive';
import { convertMigrationExport, MigrationConversionError } from '@cio/core/services/migration/converters/index';
import { convertQtiAssessment } from '@cio/core/services/migration/converters/common-cartridge/qti';
import { convertPageHtml } from '@cio/core/services/migration/converters/html';
import { decodeExportText, readExportXml, resolveExportRef } from '@cio/core/services/migration/converters/shared';
import { QUESTION_TYPE_IDS as Q } from '@cio/question-types';
import { ZMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { zip } from './fixtures/migration-archives';

const FIXTURES = join(__dirname, 'fixtures', 'migration');

async function openExport(filePath: string) {
  const archive = await openMigrationArchive(filePath, 'zip');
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

  return { archive, files };
}

async function convertFile(filePath: string) {
  const { archive, files } = await openExport(filePath);
  try {
    return ZMigrationConvertedPackage.parse(await convertMigrationExport(files));
  } finally {
    await archive.close();
  }
}

describe('Common Cartridge converter', () => {
  let dir = '';
  const convertZip = async (entries: Parameters<typeof zip>[0]) => {
    const filePath = join(dir, `${Math.random().toString(36).slice(2)}.zip`);
    await writeFile(filePath, zip(entries));
    return convertFile(filePath);
  };
  const manifest = (
    body: string,
    schema = '<schema>IMS Common Cartridge</schema><schemaversion>1.1.0</schemaversion>'
  ) =>
    Buffer.from(
      `<?xml version="1.0"?><manifest identifier="m1" xmlns="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1"><metadata>${schema}</metadata>${body}</manifest>`
    );

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cc-converter-test-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('converts an IMS Common Cartridge (CC 1.1) into modules, pages, files and a quiz, and lists what it leaves out', async () => {
    const field = (label: string, entry: string) =>
      `<qtimetadatafield><fieldlabel>${label}</fieldlabel><fieldentry>${entry}</fieldentry></qtimetadatafield>`;
    const choices = (cardinality: string, labels: string[]) =>
      `<response_lid ident="r" rcardinality="${cardinality}"><render_choice>${labels
        .map(
          (label, index) =>
            `<response_label ident="c${index}"><material><mattext>${label}</mattext></material></response_label>`
        )
        .join('')}</render_choice></response_lid>`;
    const correct = (...values: string[]) =>
      values
        .map(
          (value) =>
            `<respcondition><conditionvar><varequal respident="r">${value}</varequal></conditionvar><setvar action="Set">100</setvar></respcondition>`
        )
        .join('');
    const item = (ident: string, profile: string, title: string, body: string, scoring = '', fields = '') =>
      `<item ident="${ident}"><itemmetadata><qtimetadata>${field('cc_profile', `cc.${profile}.v0p1`)}${fields}</qtimetadata></itemmetadata>` +
      `<presentation><material><mattext texttype="text/html"><![CDATA[${title}]]></mattext></material>${body}</presentation><resprocessing>${scoring}</resprocessing></item>`;
    const qti =
      `<?xml version="1.0"?><questestinterop xmlns="http://www.imsglobal.org/xsd/ims_qtiasiv1p2"><assessment ident="a1" title="Pretest">` +
      `<qtimetadata>${field('qmd_timelimit', '30')}</qtimetadata><section ident="root">` +
      item(
        'q1',
        'multiple_choice',
        '<p>Pick B</p>',
        choices('Single', ['A', 'B']),
        correct('c1'),
        field('cc_weighting', '2')
      ) +
      item('q2', 'true_false', 'Water is dry', choices('Single', ['true', 'false']), correct('c1')) +
      item(
        'q3',
        'fib',
        'A rat box (also called a [_____])',
        '<response_str ident="r"><render_fib/></response_str>',
        correct('Skinner Box')
      ) +
      item(
        'q4',
        'mutliple_response',
        'Schools of thought',
        choices('Multiple', ['Behaviorism', 'Abstractionism', 'Functionalism']),
        correct('c0', 'c2')
      ) +
      item('q5', 'essay', 'Explain <img src="x.png"> this', '<response_str ident="r"><render_fib/></response_str>') +
      item('q6', 'pattern_match', 'Type a word', '<response_str ident="r"><render_fib/></response_str>') +
      `</section></assessment></questestinterop>`;
    const resource = (id: string, type: string, href: string) =>
      `<resource identifier="${id}" type="${type}" href="${href}"><file href="${href}"/></resource>`;

    const pkg = await convertZip([
      {
        name: 'imsmanifest.xml',
        data: manifest(
          '<organizations><organization><item identifier="root">' +
            '<item identifier="m1"><title>Week 1</title>' +
            '<item identifier="i1" identifierref="r-page"><title>Welcome</title></item>' +
            '<item identifier="i2" identifierref="r-quiz"><title>Pretest</title></item>' +
            '<item identifier="f1"><title>Readings</title><item identifier="i3" identifierref="r-image"><title>Diagram</title></item></item>' +
            '<item identifier="i4" identifierref="r-topic"><title>Introduce yourself</title></item>' +
            '<item identifier="i5" identifierref="r-tool"><title>Lab tool</title></item>' +
            '<item identifier="i6" identifierref="r-gone"><title>Lost page</title></item>' +
            '</item></item></organization></organizations>' +
            '<resources>' +
            resource('r-page', 'webcontent', 'week1/welcome.html') +
            resource('r-quiz', 'imsqti_xmlv1p2/imscc_xmlv1p1/assessment', 'r-quiz/assessment.xml') +
            resource('r-image', 'webcontent', 'week1/diagram.png') +
            resource('r-topic', 'imsdt_xmlv1p1', 'r-topic/topic.xml') +
            resource('r-tool', 'imsbasiclti_xmlv1p0', 'r-tool/lti.xml') +
            resource('r-bank', 'imsqti_xmlv1p2/imscc_xmlv1p1/question-bank', 'r-bank/bank.xml') +
            '</resources>'
        )
      },
      { name: 'week1/welcome.html', data: Buffer.from('<html><body><p>Hello</p></body></html>') },
      { name: 'week1/diagram.png', data: Buffer.from('png') },
      { name: 'r-quiz/assessment.xml', data: Buffer.from(qti) }
    ]);
    const course = pkg.courses[0]!;

    expect(pkg.source.system).toBe('common_cartridge');
    expect(course.sections).toEqual([{ sourceId: 'm1', title: 'Week 1', order: 1 }]);
    expect(
      course.lessons.map((lesson) => [lesson.sourceId, lesson.order, lesson.blocks.map((block) => block.type)])
    ).toEqual([
      ['r-page', 1, ['note']],
      ['r-image', 3, ['image']]
    ]);
    expect(course.lessons[1]!.blocks[0]).toMatchObject({ media: { archivePath: 'week1/diagram.png', kind: 'image' } });

    const quiz = course.exercises[0]!;
    expect(quiz).toMatchObject({ sourceId: 'r-quiz', sectionSourceId: 'm1', order: 2, title: 'Pretest' });
    expect(quiz.questions.map((question) => [question.sourceId, question.questionTypeId])).toEqual([
      ['r-quiz/q1', Q.RADIO],
      ['r-quiz/q2', Q.TRUE_FALSE],
      ['r-quiz/q3', Q.FILL_BLANK],
      ['r-quiz/q4', Q.CHECKBOX],
      ['r-quiz/q5', Q.TEXTAREA]
    ]);
    expect(quiz.questions[0]).toMatchObject({
      points: 2,
      options: [
        { label: 'A', isCorrect: false },
        { label: 'B', isCorrect: true }
      ]
    });
    expect(quiz.questions[1]!.settings).toEqual({ correctValue: false });
    expect(quiz.questions[2]).toMatchObject({
      question: 'A rat box (also called a ___)',
      settings: { acceptedAnswers: 'Skinner Box' }
    });
    expect(quiz.questions[3]!.options!.map((option) => option.isCorrect)).toEqual([true, false, true]);

    expect(pkg.skipped.map((entry) => [entry.kind, entry.sourceId])).toEqual([
      ['folder', 'f1'],
      ['time_limit', 'r-quiz'],
      ['question_image', 'r-quiz/q5'],
      ['question', 'r-quiz/q6'],
      ['discussion', 'r-topic'],
      ['lti', 'r-tool'],
      ['missing_content', 'i6'],
      ['question_bank', 'r-bank']
    ]);
    expect(pkg.skipped.find((entry) => entry.kind === 'question')!.reason).toBe(
      'Pattern-match questions are not supported'
    );
  });

  it('converts a Canvas export (CC 1.3) and lists what it leaves out', async () => {
    const pkg = await convertFile(join(FIXTURES, 'canvas-cc13-course.imscc'));
    const course = pkg.courses[0]!;

    expect(pkg.source.system).toBe('canvas');
    expect(course.sections).toEqual([
      { sourceId: 'i02ce3f13d96fb86be0bfcbecfc2e42ed', title: 'First Module', order: 1 }
    ]);
    expect(course.exercises.map((exercise) => [exercise.title, exercise.order, exercise.released])).toEqual([
      ['First Module Quiz 1', 1, false]
    ]);
    expect(course.exercises[0]).toMatchObject({
      description: '<p><strong>This is RCE content for Quiz 1</strong></p>',
      questions: [{ question: 'The correct answer is D', questionTypeId: Q.RADIO }]
    });
    expect(course.lessons.every((lesson) => lesson.released === false)).toBe(true);
    expect(pkg.warnings).toBeUndefined();
    expect(
      course.lessons.map((lesson) => [lesson.title, lesson.order, lesson.blocks.map((block) => block.type)])
    ).toEqual([
      ['First Module Wiki Page 1', 2, ['note']],
      ['First Module External URL 1', 3, ['note']],
      ['Sample Document', 4, ['document']],
      ['photo.jpg', 5, ['image']],
      ['The First Measured Century: 1930-1960 (60:00)', 6, ['note']]
    ]);
    expect(course.lessons[1]!.blocks[0]).toMatchObject({
      html: '<p><a href="http://google.com">First Module External URL 1</a></p>'
    });
    expect(course.lessons[2]!.blocks[0]).toMatchObject({
      name: 'Sample Document',
      media: { archivePath: 'web_resources/sample-document.pdf', kind: 'document' }
    });
    expect(pkg.skipped.map((entry) => [entry.kind, entry.title])).toEqual([
      ['text_header', 'First Module Text Header 1'],
      ['assignment', 'First Module Assignment 1'],
      ['discussion', 'First Module Discussion 1'],
      ['missing_content', 'First Module AnalyTics Beta External Tool'],
      ['assignment', 'Assignment with internal links'],
      ['question_bank', undefined]
    ]);
  });

  it('reads a Canvas quiz from its classic QTI, keeps quizzes outside modules, and holds back what is unpublished', async () => {
    const pkg = await convertFile(join(FIXTURES, 'canvas-cc13-all-question-types.imscc'));
    const course = pkg.courses[0]!;
    const quiz = course.exercises[0]!;

    expect(course.sections).toEqual([{ sourceId: 'canvas-not-in-module', title: 'Not in a module', order: 1 }]);
    expect(quiz).toMatchObject({
      sourceId: 'iaa8f9f400b29e514ea8d28fd7ed067f4',
      sectionSourceId: 'canvas-not-in-module',
      title: 'ALL QUESTION TYPES QUIZ',
      released: false,
      description: '<p>This quiz uses ALL Question Types</p>\n<p>this came from </p>'
    });
    expect(pkg.warnings).toEqual([
      '1 link placeholder(s) left in the text of pages or quizzes were removed; check the text around links to other course content'
    ]);
    expect(quiz.questions.map((question) => question.questionTypeId)).toEqual([
      Q.RADIO,
      Q.TRUE_FALSE,
      Q.CHECKBOX,
      Q.WORD_BANK,
      Q.NUMERIC,
      Q.TEXTAREA,
      Q.FILE_UPLOAD
    ]);
    expect(quiz.questions[3]).toMatchObject({
      question: 'Roses are ___, violets are ___',
      settings: { correctAnswers: ['RED', 'BLUE'], distractors: ['BLACK', 'SILVER'] }
    });
    expect(quiz.questions[4]!.settings).toEqual({ correctValue: 33.33, tolerance: 0.01 });
    expect(pkg.skipped.map((entry) => [entry.kind, entry.reason])).toEqual([
      ['question', 'Matching questions are not supported'],
      ['question', 'Formula questions are not supported'],
      ['question_image', 'Images in the question or its choices are not imported'],
      ['question', 'Text-only items have no question to answer']
    ]);
  });

  it('places Canvas wiki pages outside modules, follows item publish state and maps multiple-blank questions', async () => {
    const blankItem = (ident: string, title: string, blanks: Record<string, string[]>) =>
      `<item ident="${ident}"><itemmetadata><qtimetadata><qtimetadatafield><fieldlabel>question_type</fieldlabel><fieldentry>fill_in_multiple_blanks_question</fieldentry></qtimetadatafield></qtimetadata></itemmetadata>` +
      `<presentation><material><mattext texttype="text/html">&lt;p&gt;${title}&lt;/p&gt;</mattext></material>` +
      Object.entries(blanks)
        .map(
          ([name, answers]) =>
            `<response_lid ident="response_${name}"><render_choice>${answers
              .map(
                (answer, index) =>
                  `<response_label ident="${name}${index}"><material><mattext>${answer}</mattext></material></response_label>`
              )
              .join('')}</render_choice></response_lid>`
        )
        .join('') +
      `</presentation><resprocessing>${Object.entries(blanks)
        .flatMap(([name, answers]) =>
          answers.map(
            (_, index) =>
              `<respcondition><conditionvar><varequal respident="response_${name}">${name}${index}</varequal></conditionvar><setvar action="Add">50</setvar></respcondition>`
          )
        )
        .join('')}</resprocessing></item>`;
    const page = (title: string, state: string) =>
      Buffer.from(
        `<html><head><title>${title}</title><meta name="workflow_state" content="${state}"/></head><body><p>${title}</p></body></html>`
      );

    const pkg = await convertZip([
      {
        name: 'imsmanifest.xml',
        data: manifest(
          '<organizations><organization><item identifier="LearningModules">' +
            '<item identifier="m1"><title>Week 1</title>' +
            '<item identifier="item-open" identifierref="p-open"><title>Open page</title></item>' +
            '<item identifier="item-draft" identifierref="p-draft"><title>Draft page</title></item>' +
            '</item></item></organization></organizations>' +
            '<resources>' +
            '<resource identifier="p-open" type="webcontent" href="wiki_content/open.html"><file href="wiki_content/open.html"/></resource>' +
            '<resource identifier="p-draft" type="webcontent" href="wiki_content/draft.html"><file href="wiki_content/draft.html"/></resource>' +
            '<resource identifier="p-extra" type="webcontent" href="wiki_content/extra.html"><file href="wiki_content/extra.html"/></resource>' +
            '<resource identifier="p-hidden" type="webcontent" href="wiki_content/hidden.html"><file href="wiki_content/hidden.html"/></resource>' +
            '<resource identifier="quiz1" type="imsqti_xmlv1p2/imscc_xmlv1p1/assessment"><file href="quiz1/assessment_qti.xml"/></resource>' +
            '<resource identifier="topic1" type="imsdt_xmlv1p1"><file href="topic1.xml"/></resource>' +
            '<resource identifier="f-used" type="webcontent" href="web_resources/map.png"><file href="web_resources/map.png"/></resource>' +
            '<resource identifier="f-unused" type="webcontent" href="web_resources/handout.pdf"><file href="web_resources/handout.pdf"/></resource>' +
            '<resource identifier="f-missing" type="webcontent" href="web_resources/gone.pdf"><file href="web_resources/gone.pdf"/></resource>' +
            '</resources>',
          '<schema>IMS Common Cartridge</schema><schemaversion>1.3.0</schemaversion>'
        )
      },
      { name: 'course_settings/canvas_export.txt', data: Buffer.from('canvas') },
      {
        name: 'course_settings/module_meta.xml',
        data: Buffer.from(
          '<modules><module identifier="m1"><workflow_state>active</workflow_state><items>' +
            '<item identifier="item-open"><workflow_state>active</workflow_state></item>' +
            '<item identifier="item-draft"><workflow_state>unpublished</workflow_state></item>' +
            '</items></module></modules>'
        )
      },
      {
        name: 'wiki_content/open.html',
        data: Buffer.from(
          '<html><head><title>Open page</title></head><body><p>See <img src="%24IMS-CC-FILEBASE%24/map.png"> and $WIKI_REFERENCE$/pages/other for more</p></body></html>'
        )
      },
      { name: 'web_resources/map.png', data: Buffer.from('png') },
      { name: 'web_resources/handout.pdf', data: Buffer.from('%PDF') },
      { name: 'wiki_content/draft.html', data: page('Draft page', 'active') },
      { name: 'wiki_content/extra.html', data: page('Reference page', 'active') },
      { name: 'wiki_content/hidden.html', data: page('Hidden page', 'unpublished') },
      {
        name: 'quiz1/assessment_qti.xml',
        data: Buffer.from('<questestinterop><assessment ident="quiz1" title="CC copy"/></questestinterop>')
      },
      {
        name: 'quiz1/assessment_meta.xml',
        data: Buffer.from('<quiz identifier="quiz1"><title>Blanks quiz</title><available>true</available></quiz>')
      },
      {
        name: 'non_cc_assessments/quiz1.xml.qti',
        data: Buffer.from(
          '<questestinterop><assessment ident="quiz1" title="Blanks quiz"><section ident="root_section">' +
            blankItem('b1', 'Roses are [c1], violets are [c2]', { c1: ['red'], c2: ['blue'] }) +
            blankItem('b2', 'The capital is [city]', { city: ['Paris', 'paris'] }) +
            blankItem('b3', 'Pick [a] and [b]', { a: ['x', 'y'], b: ['z'] }) +
            '</section></assessment></questestinterop>'
        )
      }
    ]);
    const course = pkg.courses[0]!;

    expect(pkg.source.system).toBe('canvas');
    expect(course.sections.map((section) => [section.sourceId, section.order])).toEqual([
      ['m1', 1],
      ['canvas-not-in-module', 2]
    ]);
    expect(course.lessons[0]!.blocks).toMatchObject([
      { type: 'note', html: '<p>See  and for more</p>' },
      { type: 'image', media: { archivePath: 'web_resources/map.png' } }
    ]);
    expect(pkg.warnings).toEqual([
      '1 link placeholder(s) left in the text of pages or quizzes were removed; check the text around links to other course content',
      '1 file(s) in the Canvas Files area are not in a module or used by a page, so they are not imported'
    ]);
    expect(course.lessons.map((lesson) => [lesson.title, lesson.sectionSourceId, lesson.released ?? true])).toEqual([
      ['Open page', 'm1', true],
      ['Draft page', 'm1', false],
      ['Reference page', 'canvas-not-in-module', true],
      ['Hidden page', 'canvas-not-in-module', false]
    ]);
    expect(course.exercises[0]).toMatchObject({
      title: 'Blanks quiz',
      sectionSourceId: 'canvas-not-in-module',
      order: 3
    });
    expect(course.exercises[0]!.released).toBeUndefined();
    expect(course.exercises[0]!.questions.map((question) => [question.question, question.settings])).toEqual([
      ['Roses are ___, violets are ___', { acceptedAnswers: 'red, blue' }],
      ['The capital is ___', { acceptedAnswers: 'Paris, paris' }]
    ]);
    expect(pkg.skipped.map((entry) => [entry.kind, entry.sourceId, entry.reason])).toEqual([
      ['discussion', 'topic1', 'Discussions are not imported'],
      ['question', 'quiz1/b3', 'A blank accepts several answers, which questions with several blanks cannot check']
    ]);
  });

  it('orders quiz questions as the file does, with one linear pass over untrusted text', () => {
    const started = Date.now();
    const quiz = convertQtiAssessment({ questestinterop: { assessment: {} } }, 'q', ' ident="'.repeat(400_000));

    expect(quiz.questions).toEqual([]);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('gives the same ids every time, so a re-upload maps onto what the first one created', async () => {
    const first = await convertFile(join(FIXTURES, 'canvas-cc13-course.imscc'));
    const second = await convertFile(join(FIXTURES, 'canvas-cc13-course.imscc'));

    expect(second).toEqual(first);
  });

  it('maps the Canvas Common Cartridge question types', async () => {
    const { archive, files } = await openExport(join(FIXTURES, 'canvas-cc13-all-question-types.imscc'));
    try {
      const xml = await readExportXml(files, 'iaa8f9f400b29e514ea8d28fd7ed067f4/assessment_qti.xml');
      const quiz = convertQtiAssessment(xml, 'quiz');

      expect(quiz.questions.map((question) => [question.questionTypeId, question.question])).toEqual([
        [Q.RADIO, 'How many letters does the word, "RED" have?'],
        [Q.TRUE_FALSE, 'Dogs are insects'],
        [Q.CHECKBOX, 'Pick all letters of the Alphabet'],
        [Q.TEXTAREA, 'Write an Essay. Any Essay']
      ]);
      expect(quiz.questions[0]!.options!.find((option) => option.isCorrect)!.label).toBe('3');
      expect(quiz.questions[1]!.settings).toEqual({ correctValue: false });
    } finally {
      await archive.close();
    }
  });

  it('turns files a Canvas page links to into blocks and drops links to the rest of the course', async () => {
    const { archive, files } = await openExport(join(FIXTURES, 'canvas-cc13-course.imscc'));
    try {
      const path = 'iaa4b4fdadec793530c31c58a249e0879/assignment-with-internal-and-external-links.html';
      const html = decodeExportText(await files.readBytes(path, 1024 * 1024));
      const page = convertPageHtml({
        html,
        prefix: 'page',
        resolve: (ref) =>
          resolveExportRef(files.paths, 'iaa4b4fdadec793530c31c58a249e0879', ref, {
            '$IMS-CC-FILEBASE$': 'web_resources'
          }),
        isCourseLink: (ref) => /^\$(WIKI_REFERENCE|CANVAS_OBJECT_REFERENCE)\$/.test(decodeURIComponent(ref))
      });

      expect(
        page.blocks
          .filter((block) => block.type !== 'note')
          .map((block) => [
            block.type,
            'media' in block && block.media && 'archivePath' in block.media ? block.media.archivePath : null
          ])
      ).toEqual([
        ['document', 'web_resources/sample-document.pdf'],
        ['image', 'web_resources/photo.jpg']
      ]);
      const notes = page.blocks
        .filter((block) => block.type === 'note')
        .map((block) => ('html' in block ? block.html : ''));
      expect(notes.join('')).not.toMatch(/WIKI_REFERENCE|CANVAS_OBJECT_REFERENCE|IMS-CC-FILEBASE/);
      expect(notes.join('')).toContain('href="http://google.com"');
      expect(page.notes.map((note) => note.kind)).toEqual(['page_link']);
    } finally {
      await archive.close();
    }
  });

  it('never reads a file outside the export, whatever a page or manifest points at', async () => {
    const paths = ['web/page.html', 'web/a.png'];
    expect(resolveExportRef(paths, 'web', '../../etc/passwd')).toEqual({ missing: '../../etc/passwd' });
    expect(resolveExportRef(paths, 'web', '/etc/passwd')).toEqual({ missing: '/etc/passwd' });
    expect(resolveExportRef(paths, 'web', '..%2F..%2Fetc%2Fpasswd')).toEqual({ missing: '../../etc/passwd' });
    expect(resolveExportRef(paths, 'web', 'A.PNG?x=1')).toEqual({ path: 'web/a.png' });
    expect(resolveExportRef(paths, 'web', 'https://example.com/a.png')).toBeNull();

    const pkg = await convertZip([
      {
        name: 'imsmanifest.xml',
        data: manifest(
          '<organizations><organization><item identifier="root"><item identifier="i1" identifierref="r1"><title>Page</title></item></item></organization></organizations>' +
            '<resources><resource identifier="r1" type="webcontent" href="page.html"><file href="page.html"/></resource></resources>'
        )
      },
      { name: 'page.html', data: Buffer.from('<p>Hi <img src="../../secret.png"> <a href="../x.pdf">doc</a></p>') }
    ]);
    const lesson = pkg.courses[0]!.lessons[0]!;
    expect(lesson.blocks).toEqual([{ type: 'note', html: '<p>Hi  doc</p>', sourceId: 'r1/text-1' }]);
    expect(pkg.skipped.map((entry) => entry.kind)).toEqual(['missing_file']);
  });

  it('sanitizes a page before it becomes a note and reports embeds it removed', () => {
    const page = convertPageHtml({
      html: '<p onclick="steal()">Hi</p><script>alert(1)</script><iframe src="https://example.com"></iframe>',
      prefix: 'p',
      resolve: () => null
    });

    expect(page.blocks).toEqual([{ type: 'note', html: '<p>Hi</p>', sourceId: 'p/text-1' }]);
    expect(page.notes.map((note) => note.kind)).toEqual(['embed']);
  });

  it('refuses a manifest that declares a document type, naming the file, and reads text in its declared encoding', async () => {
    await expect(
      convertZip([{ name: 'imsmanifest.xml', data: Buffer.from('<!DOCTYPE manifest [<!ENTITY x "y">]><manifest/>') }])
    ).rejects.toMatchObject({
      code: 'INVALID_EXPORT',
      message: expect.stringContaining('"imsmanifest.xml" declares a document type')
    });

    expect(
      decodeExportText(Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><a>caf\xe9</a>', 'latin1'))
    ).toContain('café');
  });

  it('says what an archive is when it is not a Common Cartridge export', async () => {
    const reason = (entries: Parameters<typeof zip>[0]) =>
      convertZip(entries).catch((error: MigrationConversionError) => error);

    expect(await reason([{ name: 'moodle_backup.xml', data: Buffer.from('<moodle_backup/>') }])).toMatchObject({
      code: 'UNSUPPORTED_FORMAT',
      message: 'Moodle backups cannot be imported yet'
    });
    expect(await reason([{ name: 'imsmanifest.xml', data: manifest('', '<schema>ADL SCORM</schema>') }])).toMatchObject(
      {
        code: 'UNSUPPORTED_FORMAT',
        message: 'This is a SCORM package; add it to a course as a SCORM activity instead'
      }
    );
    expect(await reason([{ name: 'notes.txt', data: Buffer.from('x') }])).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
  });
});

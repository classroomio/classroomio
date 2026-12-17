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
    expect(course.exercises.map((exercise) => [exercise.title, exercise.order, exercise.questions.length])).toEqual([
      ['First Module Quiz 1', 1, 1]
    ]);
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
      ['assignment', 'Assignment with internal links']
    ]);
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

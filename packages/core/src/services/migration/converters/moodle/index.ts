import { posix } from 'node:path';

import { extractVimeoDetails, getYoutubeVideoId, toCanonicalVimeoUrl } from '@cio/utils';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { convertPageHtml, fileBlock, linkNote, plainText, type TPackageBlock } from '../html';
import {
  MigrationConversionError,
  attr,
  child,
  children,
  findExportFile,
  isAudioPath,
  isPagePath,
  readExportText,
  readExportXml,
  text,
  type TExportFiles,
  type TResolvedRef,
  type TXmlNode
} from '../shared';
import { convertMoodleQuiz, readQuestionBank, type TMoodleQuestionBank } from './questions';
import { escapeHtml, moodleHtml, moodleText } from './text';

type TPackage = TMigrationConvertedPackage;
type TCourse = TPackage['courses'][number];
type TSkipped = TPackage['skipped'][number];

type TMoodleFile = { archivePath: string; fileName: string; path: string; sortorder: number };
type TActivity = { moduleId: string; sectionId: string; moduleName: string; title: string; directory: string };
type TContext = {
  files: TExportFiles;
  base: string;
  idPrefix: string;
  course: TCourse;
  skipped: TSkipped[];
  /** Files by area (`contextid|component|filearea|itemid`), each by its path inside the area. */
  areas: Map<string, Map<string, TMoodleFile>>;
  bank: TMoodleQuestionBank;
  placeholders: number;
};
type TPlacement = { sectionSourceId: string; nextOrder: () => number; held: boolean };

/** Links Moodle encodes in backups (`$@PAGEVIEWBYID*12@$`), and file links left in text. */
const MOODLE_PLACEHOLDER = /\$@[A-Z][A-Z0-9_]*(?:\*[0-9]+)*@\$|@@PLUGINFILE@@[^\s<>"']*/;
const PLUGINFILE = '@@PLUGINFILE@@';

const SKIP_REASONS: Record<string, [kind: string, reason: string]> = {
  forum: ['discussion', 'Forums are not imported'],
  assign: ['assignment', 'Assignments are not imported'],
  lti: ['lti', 'External tools (LTI) are not imported'],
  scorm: ['scorm', 'SCORM packages are not imported; add them to a course as a SCORM activity'],
  qbank: ['question_bank', 'Question banks are not imported; the questions used in quizzes are']
};

function skip(context: TContext, kind: string, item: { sourceId?: string; title?: string }, reason: string) {
  context.skipped.push({
    kind,
    reason,
    courseSourceId: context.course.sourceId,
    ...(item.sourceId ? { sourceId: item.sourceId } : {}),
    ...(item.title ? { title: item.title.slice(0, 255) } : {})
  });
}

async function readXml(context: TContext, ...parts: string[]) {
  const wanted = posix.join(context.base || '.', ...parts);
  const path = findExportFile(context.files.paths, wanted);
  if (!path) throw new MigrationConversionError('INVALID_EXPORT', `"${wanted}" is missing from the backup`);

  return readExportXml(context.files, path);
}

/** Reads `files.xml`: every file of the backup by the area that holds it; the bytes sit under `files/` by hash. */
function readFiles(root: TXmlNode | undefined, base: string) {
  const areas = new Map<string, Map<string, TMoodleFile>>();
  for (const file of children(child(root, 'files'), 'file')) {
    const hash = text(child(file, 'contenthash')).trim().toLowerCase();
    const fileName = moodleText(child(file, 'filename'));
    if (!/^[0-9a-f]{40}$/.test(hash) || !fileName || fileName === '.') continue;
    const area = [
      text(child(file, 'contextid')).trim(),
      text(child(file, 'component')).trim(),
      text(child(file, 'filearea')).trim(),
      text(child(file, 'itemid')).trim()
    ].join('|');
    const path = posix.normalize(`/${moodleText(child(file, 'filepath'))}/${fileName}`);
    const files = areas.get(area) ?? new Map<string, TMoodleFile>();
    files.set(path, {
      archivePath: posix.join(base || '.', 'files', hash.slice(0, 2), hash),
      fileName,
      path,
      sortorder: Number(text(child(file, 'sortorder'))) || 0
    });
    areas.set(area, files);
  }

  return areas;
}

function areaKey(contextId: string, component: string, fileArea: string, itemId = '0') {
  return [contextId, component, fileArea, itemId].join('|');
}

function locate(context: TContext, file: TMoodleFile): TResolvedRef {
  const path = findExportFile(context.files.paths, file.archivePath);

  return path ? { path, fileName: file.fileName } : { missing: file.fileName };
}

/**
 * Resolves `@@PLUGINFILE@@/…` in one area's text to the file it names. With `folder`, relative links resolve inside
 * the area too, for an HTML file whose images sit next to it.
 */
function areaResolver(context: TContext, area: string, folder?: string) {
  return (ref: string): TResolvedRef => {
    let value = ref.trim().split(/[?#]/)[0] ?? '';
    try {
      value = decodeURIComponent(value);
    } catch {}
    if (value.startsWith(PLUGINFILE)) {
      value = value.slice(PLUGINFILE.length);
    } else if (folder === undefined || !value || value.includes('$@') || /^([a-z][a-z0-9+.-]*:|\/|#)/i.test(value)) {
      return null;
    } else {
      value = posix.join(folder, value);
    }
    const path = posix.normalize(`/${value}`);
    const file = context.areas.get(area)?.get(path);

    return file ? locate(context, file) : { missing: path };
  };
}

function isMoodleLink(ref: string) {
  try {
    return decodeURIComponent(ref).includes('$@');
  } catch {
    return ref.includes('$@');
  }
}

function convertHtml(context: TContext, html: string, resolve: (ref: string) => TResolvedRef, prefix: string) {
  const converted = convertPageHtml({
    html,
    prefix,
    resolve,
    isCourseLink: isMoodleLink,
    placeholders: MOODLE_PLACEHOLDER
  });
  context.placeholders += converted.placeholders;

  return converted;
}

/** Blocks for one Moodle text field; what does not come across is reported against `sourceId`. */
function fieldBlocks(
  context: TContext,
  input: { node: TXmlNode | undefined; field: string; area: string; prefix: string; sourceId: string; title: string }
) {
  const html = moodleHtml(moodleText(child(input.node, input.field)), text(child(input.node, `${input.field}format`)));
  if (!html.trim()) return [];
  const { blocks, notes } = convertHtml(context, html, areaResolver(context, input.area), input.prefix);
  for (const note of notes) skip(context, note.kind, { sourceId: input.sourceId, title: input.title }, note.reason);

  return blocks;
}

function addLesson(
  context: TContext,
  placement: TPlacement,
  lesson: { sourceId: string; title: string; blocks: TPackageBlock[]; held: boolean }
) {
  context.course.lessons.push({
    sourceId: lesson.sourceId,
    sectionSourceId: placement.sectionSourceId,
    title: lesson.title.slice(0, 255) || 'Untitled lesson',
    order: placement.nextOrder(),
    ...(lesson.held ? { released: false } : {}),
    blocks: lesson.blocks
  });
}

function linkBlock(url: string, title: string, sourceId: string): TPackageBlock | null {
  const youtube = getYoutubeVideoId(url);
  if (youtube) return { type: 'video', link: `https://www.youtube.com/watch?v=${youtube}`, sourceId };
  const vimeo = toCanonicalVimeoUrl(extractVimeoDetails(url) ?? '');
  if (vimeo) return { type: 'video', link: vimeo, sourceId };
  if (!/^https?:\/\//i.test(url)) return null;

  return { type: 'note', html: linkNote(url, title || url), sourceId };
}

/** Blocks for files of an area, in name order; files lessons cannot hold are reported once per kind. */
function filesBlocks(
  context: TContext,
  files: TMoodleFile[],
  prefix: string,
  owner: { sourceId: string; title: string }
) {
  const blocks: TPackageBlock[] = [];
  const reported = new Set<string>();
  const report = (kind: string, reason: string) => {
    if (reported.has(kind)) return;
    reported.add(kind);
    skip(context, kind, owner, reason);
  };
  for (const file of files) {
    const located = locate(context, file);
    if (!located || 'missing' in located) {
      report('missing_content', 'A file the activity uses is not in the backup');
      continue;
    }
    if (isAudioPath(file.fileName)) {
      report('audio', 'Audio files are not imported');
      continue;
    }
    const block = fileBlock(located.path, file.fileName, `${prefix}/file-${file.path}`.slice(0, 255), file.fileName);
    if (block) blocks.push(block);
    else report('file', 'Files of this type cannot be added to a lesson');
  }

  return blocks;
}

function areaFiles(context: TContext, area: string) {
  return [...(context.areas.get(area)?.values() ?? [])].sort((a, b) => a.path.localeCompare(b.path));
}

/** A resource's main file: the one Moodle marks first, else the only or first one. */
async function resourceBlocks(
  context: TContext,
  area: string,
  prefix: string,
  owner: { sourceId: string; title: string }
) {
  const files = areaFiles(context, area);
  const main = [...files].sort((a, b) => b.sortorder - a.sortorder)[0];
  if (!main) {
    skip(context, 'missing_content', owner, 'The file of this resource is not in the backup');
    return [];
  }
  const located = locate(context, main);
  if (located && 'path' in located && isPagePath(main.fileName)) {
    const html = await readExportText(context.files, located.path);
    const { blocks, notes } = convertHtml(context, html, areaResolver(context, area, posix.dirname(main.path)), prefix);
    for (const note of notes) skip(context, note.kind, owner, note.reason);
    return blocks;
  }

  return filesBlocks(context, [main], prefix, owner);
}

/** A quiz intro as note HTML; files it uses are reported, since an exercise description holds text only. */
function quizDescription(context: TContext, quiz: TXmlNode, area: string, sourceId: string, title: string) {
  const blocks = fieldBlocks(context, {
    node: quiz,
    field: 'intro',
    area,
    prefix: `${sourceId}/description`,
    sourceId,
    title
  });
  if (blocks.some((block) => block.type !== 'note')) {
    skip(context, 'file', { sourceId, title }, 'Files in a quiz description are not imported');
  }

  return blocks.flatMap((block) => (block.type === 'note' ? [block.html] : [])).join('');
}

/** Access restrictions: modules keep them in `availability`, sections in `availabilityjson`. */
function hasRestrictions(node: TXmlNode | undefined, field = 'availability') {
  const value = moodleText(child(node, field)).trim();
  if (!value) return false;
  try {
    const parsed = JSON.parse(value) as { c?: unknown[] };
    return Array.isArray(parsed.c) && parsed.c.length > 0;
  } catch {
    return true;
  }
}

async function placeActivity(context: TContext, placement: TPlacement, activity: TActivity) {
  const sourceId = `${context.idPrefix}/activity-${activity.moduleId}`;
  const title = activity.title;
  const owner = { sourceId, title };
  const known = ['page', 'label', 'url', 'resource', 'folder', 'book', 'quiz'];
  if (!known.includes(activity.moduleName)) {
    const [kind, reason] = SKIP_REASONS[activity.moduleName] ?? [
      activity.moduleName || 'other',
      `Moodle "${activity.moduleName}" activities are not imported`
    ];
    skip(context, kind, owner, reason);
    return;
  }

  const module = child(await readXml(context, activity.directory, 'module.xml'), 'module');
  if (text(child(module, 'deletioninprogress')).trim() === '1') return;
  let held = placement.held || text(child(module, 'visible')).trim() === '0';
  if (hasRestrictions(module)) {
    held = true;
    skip(
      context,
      'restriction',
      owner,
      'Access restrictions are not kept, so the item is held back; release it when ready'
    );
  }

  const root = child(await readXml(context, activity.directory, `${activity.moduleName}.xml`), 'activity');
  const node = child(root, activity.moduleName);
  const contextId = attr(root, 'contextid');
  const component = `mod_${activity.moduleName}`;
  const instanceId = attr(node, 'id') || activity.moduleId;
  const contentArea = (fileArea: string) => areaKey(contextId, component, fileArea, instanceId);
  const intro = (prefix: string) =>
    fieldBlocks(context, {
      node,
      field: 'intro',
      area: areaKey(contextId, component, 'intro'),
      prefix,
      sourceId,
      title
    });

  switch (activity.moduleName) {
    case 'page': {
      const blocks = fieldBlocks(context, {
        node,
        field: 'content',
        area: contentArea('content'),
        prefix: sourceId,
        sourceId,
        title
      });
      addLesson(context, placement, { sourceId, title, blocks, held });
      return;
    }
    case 'label': {
      addLesson(context, placement, { sourceId, title, blocks: intro(sourceId), held });
      return;
    }
    case 'url': {
      const url = moodleText(child(node, 'externalurl')).trim();
      const block = linkBlock(url, title, `${sourceId}/link`);
      if (!block) {
        skip(context, 'link', owner, 'Only web links to http and https addresses are imported');
        return;
      }
      addLesson(context, placement, { sourceId, title, blocks: [...intro(`${sourceId}/intro`), block], held });
      return;
    }
    case 'resource': {
      const blocks = await resourceBlocks(context, contentArea('content'), `${sourceId}/file`, owner);
      if (blocks.length === 0) return;
      addLesson(context, placement, { sourceId, title, blocks: [...intro(`${sourceId}/intro`), ...blocks], held });
      return;
    }
    case 'folder': {
      const files = areaFiles(context, contentArea('content'));
      const blocks = filesBlocks(context, files, sourceId, owner);
      if (blocks.length === 0) {
        if (files.length === 0) skip(context, 'empty', owner, 'The folder has no files');
        return;
      }
      addLesson(context, placement, { sourceId, title, blocks: [...intro(`${sourceId}/intro`), ...blocks], held });
      return;
    }
    case 'book': {
      const blocks = intro(`${sourceId}/intro`);
      const chapters = children(child(node, 'chapters'), 'chapter').sort(
        (a, b) => Number(text(child(a, 'pagenum'))) - Number(text(child(b, 'pagenum')))
      );
      const customTitles = text(child(node, 'customtitles')).trim() === '1';
      for (const chapter of chapters) {
        const chapterId = attr(chapter, 'id');
        const chapterTitle = moodleText(child(chapter, 'title')).trim();
        if (text(child(chapter, 'hidden')).trim() === '1') {
          skip(
            context,
            'chapter',
            { sourceId: `${sourceId}/chapter-${chapterId}`, title: chapterTitle },
            'Hidden book chapters are not imported'
          );
          continue;
        }
        const heading = text(child(chapter, 'subchapter')).trim() === '1' ? 'h3' : 'h2';
        const content = moodleHtml(moodleText(child(chapter, 'content')), text(child(chapter, 'contentformat')));
        const html = customTitles ? content : `<${heading}>${escapeHtml(chapterTitle)}</${heading}>${content}`;
        const converted = convertHtml(
          context,
          html,
          areaResolver(context, areaKey(contextId, component, 'chapter', chapterId)),
          `${sourceId}/chapter-${chapterId}`
        );
        for (const note of converted.notes) skip(context, note.kind, owner, note.reason);
        blocks.push(...converted.blocks);
      }
      addLesson(context, placement, { sourceId, title, blocks, held });
      return;
    }
    case 'quiz': {
      const quiz = convertMoodleQuiz(context.bank, node ?? {}, sourceId);
      for (const note of quiz.notes)
        skip(context, note.kind, { sourceId: note.sourceId, title: note.title ?? title }, note.reason);
      if (Number(text(child(node, 'timelimit'))) > 0) skip(context, 'time_limit', owner, 'Time limits are not kept');
      const description = quizDescription(context, node ?? {}, areaKey(contextId, component, 'intro'), sourceId, title);
      context.course.exercises.push({
        sourceId,
        sectionSourceId: placement.sectionSourceId,
        title: title.slice(0, 255) || 'Untitled quiz',
        ...(description ? { description } : {}),
        order: placement.nextOrder(),
        ...(held ? { released: false } : {}),
        questions: quiz.questions
      });
      return;
    }
  }
}

/** Isolates one activity: content that cannot be read is reported and the rest of the backup still converts. */
async function placeSafely(context: TContext, placement: TPlacement, activity: TActivity) {
  try {
    await placeActivity(context, placement, activity);
  } catch (error) {
    if (!(error instanceof MigrationConversionError)) throw error;
    skip(
      context,
      'unreadable',
      { sourceId: `${context.idPrefix}/activity-${activity.moduleId}`, title: activity.title },
      error.message
    );
  }
}

type TSection = {
  id: string;
  number: number;
  title: string;
  node: TXmlNode | undefined;
  sequence: string[];
  hidden: boolean;
  /** Moodle 4.5 subsections: the delegated section of a subsection activity. */
  delegatedTo: string;
};

async function readSection(context: TContext, entry: TXmlNode): Promise<TSection> {
  const id = text(child(entry, 'sectionid')).trim();
  const node = child(await readXml(context, text(child(entry, 'directory')).trim(), 'section.xml'), 'section');
  const number = Number(text(child(node, 'number')));
  const name = moodleText(child(node, 'name')).trim() || moodleText(child(entry, 'title')).trim();
  const component = moodleText(child(node, 'component')).trim();

  return {
    id,
    number: Number.isFinite(number) ? number : 0,
    title: name || (number === 0 ? 'General' : `Section ${number}`),
    node,
    sequence: moodleText(child(node, 'sequence'))
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
    hidden: text(child(node, 'visible')).trim() === '0',
    delegatedTo: component === 'mod_subsection' ? moodleText(child(node, 'itemid')).trim() : ''
  };
}

/** Whether the backup holds user data, which is never imported from Moodle. */
function includesUsers(information: TXmlNode | undefined) {
  return children(child(information, 'settings'), 'setting').some(
    (setting) =>
      text(child(setting, 'level')).trim() === 'root' &&
      text(child(setting, 'name')).trim() === 'users' &&
      text(child(setting, 'value')).trim() === '1'
  );
}

/**
 * Converts a Moodle 2.x or later course backup into a migration package: one course; sections stay sections; pages,
 * labels, links, files, folders and books become lessons, with `@@PLUGINFILE@@` files from `files.xml` as media;
 * quizzes become exercises with questions from `questions.xml`. Hidden or restricted items come in held back. Other
 * activities are listed in `skipped`. Ids come from Moodle's section, activity and question ids, prefixed with the
 * site's identifier hash because those ids repeat across sites.
 */
export async function convertMoodleBackup(files: TExportFiles, backupPath: string): Promise<TPackage> {
  const information = child(await readExportXml(files, backupPath), 'moodle_backup', 'information');
  if (!information) throw new MigrationConversionError('INVALID_EXPORT', `"${backupPath}" is not a Moodle backup`);
  const type = text(child(child(child(information, 'details'), 'detail'), 'type')).trim();
  if (type && type !== 'course') {
    throw new MigrationConversionError(
      'UNSUPPORTED_FORMAT',
      `This backup holds a single ${type}; back up the whole course and upload that file`
    );
  }

  const base = posix.dirname(backupPath) === '.' ? '' : posix.dirname(backupPath);
  const contents = child(information, 'contents');
  const courseEntry = child(contents, 'course');
  const site = text(child(information, 'original_site_identifier_hash')).trim().slice(0, 12) || 'moodle';
  const courseId = text(child(courseEntry, 'courseid')).trim() || text(child(information, 'original_course_id')).trim();
  const idPrefix = `${site}/course-${courseId || '0'}`;

  const context: TContext = {
    files,
    base,
    idPrefix,
    course: { sourceId: idPrefix, title: '', description: '', sections: [], lessons: [], exercises: [] },
    skipped: [],
    areas: new Map(),
    bank: readQuestionBank(undefined),
    placeholders: 0
  };
  const filesXml = findExportFile(files.paths, posix.join(base || '.', 'files.xml'));
  context.areas = readFiles(filesXml ? await readExportXml(files, filesXml) : undefined, base);
  const questionsXml = findExportFile(files.paths, posix.join(base || '.', 'questions.xml'));
  context.bank = readQuestionBank(questionsXml ? await readExportXml(files, questionsXml) : undefined);

  const courseNode = child(
    await readXml(context, text(child(courseEntry, 'directory')).trim() || 'course', 'course.xml'),
    'course'
  );
  const title =
    moodleText(child(courseNode, 'fullname')).trim() ||
    moodleText(child(information, 'original_course_fullname')).trim() ||
    'Imported course';
  const summary = plainText(
    moodleHtml(moodleText(child(courseNode, 'summary')), text(child(courseNode, 'summaryformat')))
  );
  context.course.title = title.slice(0, 255);
  context.course.description = summary ? `<p>${escapeHtml(summary)}</p>` : '';
  const courseContext = attr(courseNode, 'contextid');

  const activities = children(child(contents, 'activities'), 'activity').map((activity) => ({
    moduleId: text(child(activity, 'moduleid')).trim(),
    sectionId: text(child(activity, 'sectionid')).trim(),
    moduleName: text(child(activity, 'modulename')).trim().toLowerCase(),
    title: moodleText(child(activity, 'title')).trim(),
    directory: text(child(activity, 'directory')).trim()
  }));
  const byModule = new Map(activities.map((activity) => [activity.moduleId, activity]));
  const sections = await Promise.all(
    children(child(contents, 'sections'), 'section').map((entry) => readSection(context, entry))
  );
  const delegated = new Map(
    sections.filter((section) => section.delegatedTo).map((section) => [section.delegatedTo, section])
  );

  /** Activities of a section in course order: its sequence first, then any the sequence misses. */
  const activitiesOf = (section: TSection) => {
    const listed = section.sequence.flatMap((id) => (byModule.get(id) ? [byModule.get(id)!] : []));
    const rest = activities.filter(
      (activity) => activity.sectionId === section.id && !section.sequence.includes(activity.moduleId)
    );
    return [...listed, ...rest];
  };

  let sectionOrder = 0;
  for (const section of sections.filter((entry) => !entry.delegatedTo).sort((a, b) => a.number - b.number)) {
    const sectionSourceId = `${idPrefix}/section-${section.id}`;
    context.course.sections.push({
      sourceId: sectionSourceId,
      title: section.title.slice(0, 255),
      order: ++sectionOrder
    });
    let position = 0;
    let held = section.hidden;
    if (hasRestrictions(section.node, 'availabilityjson')) {
      held = true;
      skip(
        context,
        'restriction',
        { sourceId: sectionSourceId, title: section.title },
        "Access restrictions are not kept, so the section's items are held back; release them when ready"
      );
    }
    const placement: TPlacement = { sectionSourceId, nextOrder: () => ++position, held };

    const summaryId = `${sectionSourceId}/summary`;
    const summary = fieldBlocks(context, {
      node: section.node,
      field: 'summary',
      area: areaKey(courseContext, 'course', 'section', section.id),
      prefix: summaryId,
      sourceId: summaryId,
      title: section.title
    });
    if (summary.length > 0)
      addLesson(context, placement, { sourceId: summaryId, title: section.title, blocks: summary, held });

    for (const activity of activitiesOf(section)) {
      if (activity.moduleName !== 'subsection') {
        await placeSafely(context, placement, activity);
        continue;
      }
      const root = child(
        await readXml(context, activity.directory, 'subsection.xml').catch(() => undefined),
        'activity'
      );
      const inner = delegated.get(attr(root, 'id'));
      skip(
        context,
        'folder',
        { sourceId: `${idPrefix}/activity-${activity.moduleId}`, title: activity.title },
        'Subsections are flattened; their items are imported into the section'
      );
      if (!inner) continue;
      const innerPlacement = { ...placement, held: placement.held || inner.hidden };
      for (const innerActivity of activitiesOf(inner)) await placeSafely(context, innerPlacement, innerActivity);
    }
  }

  const warnings: string[] = [];
  if (context.placeholders > 0) {
    warnings.push(
      `${context.placeholders} Moodle link(s) left in the text of pages or quizzes were removed; check the text around links to other course content`
    );
  }
  if (includesUsers(information)) {
    warnings.push('The backup includes user data; students and their progress are not imported from Moodle backups');
  }

  return {
    formatVersion: 1,
    source: { system: 'moodle', label: context.course.title },
    courses: [context.course],
    students: [],
    skipped: context.skipped,
    ...(warnings.length > 0 ? { warnings } : {})
  };
}

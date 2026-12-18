import { posix } from 'node:path';

import { extractVimeoDetails, getYoutubeVideoId, toCanonicalVimeoUrl } from '@cio/utils';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { convertPageHtml, fileBlock, linkNote, type TPackageBlock } from '../html';
import {
  MigrationConversionError,
  attr,
  child,
  children,
  isAudioPath,
  isPagePath,
  readExportText,
  readExportXml,
  readExportXmlWithSource,
  resolveExportRef,
  text,
  type TExportFiles,
  type TXmlNode
} from '../shared';
import {
  canvasPageTitle,
  isUnpublishedCanvasPage,
  readCanvasExtras,
  readCanvasQuiz,
  type TCanvasExtras
} from './canvas';
import { convertQtiAssessment } from './qti';

type TPackage = TMigrationConvertedPackage;
type TCourse = TPackage['courses'][number];
type TSkipped = TPackage['skipped'][number];

type TResource = { identifier: string; type: string; href: string; files: string[] };
type TItem = { identifier: string; ref: string; title: string; children: TItem[] };
type TContext = {
  files: TExportFiles;
  base: string;
  resources: Map<string, TResource>;
  course: TCourse;
  skipped: TSkipped[];
  roots: Record<string, string>;
  used: Set<string>;
  canvas: TCanvasExtras | null;
  placeholders: number;
};

/** Content Canvas keeps outside modules (wiki pages and quizzes) is placed in this section, after the modules. */
const CANVAS_OUTSIDE_MODULES = { sourceId: 'canvas-not-in-module', title: 'Not in a module' };

/** Canvas writes these instead of a relative path: links to files, and links to other course content. */
const CANVAS_FILE_ROOTS = ['$IMS-CC-FILEBASE$', '$IMS_CC_FILEBASE$'];
const CANVAS_COURSE_LINK = /^\$(WIKI_REFERENCE|CANVAS_OBJECT_REFERENCE|CANVAS_COURSE_REFERENCE)\$/;
const CANVAS_PLACEHOLDER =
  /\$(?:WIKI_REFERENCE|CANVAS_OBJECT_REFERENCE|CANVAS_COURSE_REFERENCE|IMS-CC-FILEBASE|IMS_CC_FILEBASE)\$[^\s<>"']*/;

type TResourceKind =
  | 'webcontent'
  | 'weblink'
  | 'discussion'
  | 'lti'
  | 'assessment'
  | 'question_bank'
  | 'assignment'
  | 'associated'
  | 'other';

/** The kind of a resource whatever Common Cartridge version (1.0 to 1.3) named its type. */
export function resourceKind(type: string): TResourceKind {
  const value = type.toLowerCase();
  if (value === 'webcontent') return 'webcontent';
  if (/^imswl_xmlv1p\d$/.test(value)) return 'weblink';
  if (/^imsdt_xmlv1p\d$/.test(value)) return 'discussion';
  if (/^imsbasiclti_xmlv1p\d$/.test(value) || value.startsWith('imslti')) return 'lti';
  if (/^imsqti_xmlv1p2\/imscc_xmlv1p\d\/assessment$/.test(value)) return 'assessment';
  if (/^imsqti_xmlv1p2\/imscc_xmlv1p\d\/question-bank$/.test(value)) return 'question_bank';
  if (/^assignment_xmlv1p\d$/.test(value)) return 'assignment';
  if (/^associatedcontent\/imscc_xmlv1p\d\/learning-application-resource$/.test(value)) return 'associated';

  return 'other';
}

const SKIP_REASONS = {
  discussion: 'Discussions are not imported',
  lti: 'External tools (LTI) are not imported',
  assignment: 'Assignments are not imported',
  question_bank: 'Question banks are not imported; the questions used in quizzes are',
  missing_content: 'The export refers to content that is not in it',
  text_header: 'Text headers inside modules are not imported',
  folder: 'Folders inside a module are flattened; their items are imported into the module',
  audio: 'Audio files are not imported',
  file: 'Files of this type cannot be added to a lesson',
  quiz: 'Quizzes that are not in the course outline are not imported'
} as const;

function itemsOf(node: TXmlNode): TItem[] {
  return children(node, 'item').map((item) => ({
    identifier: attr(item, 'identifier'),
    ref: attr(item, 'identifierref'),
    title: text(child(item, 'title')).trim(),
    children: itemsOf(item)
  }));
}

function lomText(metadata: TXmlNode | undefined, field: string) {
  const general = child(child(metadata, 'lom'), 'general');
  const node = child(general, field);

  return text(child(node, 'string') ?? node).trim();
}

function escapeText(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function skip(
  context: TContext,
  kind: keyof typeof SKIP_REASONS | string,
  item: { sourceId?: string; title?: string },
  reason?: string
) {
  context.skipped.push({
    kind,
    reason: reason ?? SKIP_REASONS[kind as keyof typeof SKIP_REASONS] ?? 'This content is not supported',
    courseSourceId: context.course.sourceId,
    ...(item.sourceId ? { sourceId: item.sourceId } : {}),
    ...(item.title ? { title: item.title } : {})
  });
}

/** A content id for a placed resource: its own identifier, or that plus the item when it is placed twice. */
function contentId(context: TContext, resource: TResource, item: TItem) {
  let id = resource.identifier;
  if (context.used.has(id)) id = `${resource.identifier}@${item.identifier}`;
  for (let count = 2; context.used.has(id); count += 1) id = `${resource.identifier}@${item.identifier}~${count}`;
  context.used.add(id);

  return id;
}

function resourcePath(context: TContext, resource: TResource) {
  const href = resource.href || resource.files[0] || '';
  if (!href) return null;

  return resolveExportRef(context.files.paths, context.base, href);
}

function weblinkBlock(url: string, title: string, sourceId: string): TPackageBlock | null {
  const youtube = getYoutubeVideoId(url);
  if (youtube) return { type: 'video', link: `https://www.youtube.com/watch?v=${youtube}`, sourceId };
  const vimeo = toCanonicalVimeoUrl(extractVimeoDetails(url) ?? '');
  if (vimeo) return { type: 'video', link: vimeo, sourceId };
  if (!/^https?:\/\//i.test(url)) return null;

  return { type: 'note', html: linkNote(url, title || url), sourceId };
}

function convertHtml(context: TContext, html: string, baseDir: string, prefix: string) {
  const converted = convertPageHtml({
    html,
    prefix,
    placeholders: CANVAS_PLACEHOLDER,
    resolve: (ref) => resolveExportRef(context.files.paths, baseDir, ref, context.roots),
    isCourseLink: (ref) => {
      try {
        return CANVAS_COURSE_LINK.test(decodeURIComponent(ref.trim()));
      } catch {
        return false;
      }
    }
  });
  context.placeholders += converted.placeholders;

  return converted;
}

async function readPage(context: TContext, path: string, prefix: string, itemTitle: string) {
  const html = await readExportText(context.files, path);
  const title = itemTitle || (context.canvas ? canvasPageTitle(html) : '') || path.split('/').pop() || '';
  const { blocks, notes } = convertHtml(context, html, posix.dirname(path), prefix);
  for (const pageNote of notes) skip(context, pageNote.kind, { sourceId: prefix, title }, pageNote.reason);

  return { blocks, title, unpublished: context.canvas ? isUnpublishedCanvasPage(html) : false };
}

/** Where items go; `held` marks a Canvas module that is unpublished, so its items stay held back from students. */
type TPlacement = { sectionSourceId?: string; nextOrder: () => number; held?: boolean };

function addLesson(
  context: TContext,
  placement: TPlacement,
  lesson: { sourceId: string; title: string; blocks: TPackageBlock[]; held: boolean }
) {
  context.course.lessons.push({
    sourceId: lesson.sourceId,
    ...(placement.sectionSourceId ? { sectionSourceId: placement.sectionSourceId } : {}),
    title: lesson.title || 'Untitled lesson',
    order: placement.nextOrder(),
    ...(lesson.held ? { released: false } : {}),
    blocks: lesson.blocks
  });
}

async function placeFile(
  context: TContext,
  placement: TPlacement,
  item: TItem,
  resource: TResource,
  path: string,
  held: boolean
) {
  const sourceId = contentId(context, resource, item);
  if (isPagePath(path)) {
    const page = await readPage(context, path, sourceId, item.title);
    addLesson(context, placement, { sourceId, title: page.title, blocks: page.blocks, held: held || page.unpublished });
    return;
  }
  const title = item.title || path.split('/').pop() || '';
  const block = fileBlock(path, title, `${sourceId}/file`);
  if (!block) {
    skip(context, isAudioPath(path) ? 'audio' : 'file', { sourceId, title });
    return;
  }
  addLesson(context, placement, { sourceId, title, blocks: [block], held });
}

/** A quiz description as note HTML; files it uses are reported, since an exercise description holds text only. */
function quizDescription(context: TContext, html: string, sourceId: string, title: string) {
  if (!html) return '';
  const { blocks, notes } = convertHtml(context, html, context.base, `${sourceId}/description`);
  for (const note of notes) skip(context, note.kind, { sourceId, title }, note.reason);
  if (blocks.some((block) => block.type !== 'note')) {
    skip(context, 'file', { sourceId, title }, 'Files in a quiz description are not imported');
  }

  return blocks.flatMap((block) => (block.type === 'note' ? [block.html] : [])).join('');
}

async function placeQuiz(context: TContext, placement: TPlacement, item: TItem, resource: TResource, held: boolean) {
  const canvasQuiz = context.canvas ? await readCanvasQuiz(context.files, context.base, resource.identifier) : null;
  const resolved = canvasQuiz?.qtiPath ? { path: canvasQuiz.qtiPath } : resourcePath(context, resource);
  if (!resolved || 'missing' in resolved) {
    skip(context, 'missing_content', { sourceId: resource.identifier, title: item.title });
    return;
  }
  const sourceId = contentId(context, resource, item);
  const qti = await readExportXmlWithSource(context.files, resolved.path);
  const quiz = convertQtiAssessment(qti.root, sourceId, qti.source);
  const title = item.title || canvasQuiz?.title || quiz.title || 'Untitled quiz';
  for (const note of quiz.notes) {
    skip(context, note.kind, { sourceId: note.sourceId, title: note.title ?? title }, note.reason);
  }
  const description = quizDescription(context, canvasQuiz?.description ?? '', sourceId, title);
  context.course.exercises.push({
    sourceId,
    ...(placement.sectionSourceId ? { sectionSourceId: placement.sectionSourceId } : {}),
    title,
    ...(description ? { description } : {}),
    order: placement.nextOrder(),
    ...(held || canvasQuiz?.unpublished ? { released: false } : {}),
    questions: quiz.questions
  });
}

async function placeItem(context: TContext, placement: TPlacement, item: TItem) {
  const resource = context.resources.get(item.ref);
  if (!resource) {
    skip(context, 'missing_content', { sourceId: item.identifier, title: item.title });
    return;
  }
  const held = Boolean(placement.held || context.canvas?.unpublishedItems.has(item.identifier));

  const kind = resourceKind(resource.type);
  switch (kind) {
    case 'webcontent':
    case 'associated': {
      if (kind === 'associated' && resource.files.some((file) => /(^|\/)assignment_settings\.xml$/.test(file))) {
        skip(context, 'assignment', { sourceId: resource.identifier, title: item.title });
        return;
      }
      const resolved = resourcePath(context, resource);
      if (!resolved || 'missing' in resolved) {
        skip(context, 'missing_content', { sourceId: resource.identifier, title: item.title });
        return;
      }
      if (kind === 'associated' && !isPagePath(resolved.path)) {
        skip(context, 'other', { sourceId: resource.identifier, title: item.title });
        return;
      }
      await placeFile(context, placement, item, resource, resolved.path, held);
      return;
    }
    case 'weblink': {
      const resolved = resourcePath(context, resource);
      if (!resolved || 'missing' in resolved) {
        skip(context, 'missing_content', { sourceId: resource.identifier, title: item.title });
        return;
      }
      const link = await readExportXml(context.files, resolved.path);
      const webLink = child(link, 'webLink');
      const title = item.title || text(child(webLink, 'title')).trim();
      const sourceId = contentId(context, resource, item);
      const block = weblinkBlock(attr(child(webLink, 'url'), 'href').trim(), title, `${sourceId}/link`);
      if (!block) {
        skip(context, 'link', { sourceId, title }, 'Only web links to http and https addresses are imported');
        return;
      }
      addLesson(context, placement, { sourceId, title, blocks: [block], held });
      return;
    }
    case 'assessment': {
      await placeQuiz(context, placement, item, resource, held);
      return;
    }
    case 'discussion':
    case 'lti':
    case 'assignment':
    case 'question_bank':
      skip(context, kind, { sourceId: resource.identifier, title: item.title });
      return;
    default:
      skip(
        context,
        'other',
        { sourceId: resource.identifier, title: item.title },
        `Content of type "${resource.type}" is not supported`
      );
  }
}

/** Leaves of a module in order; folders inside it are flattened, and text headers reported. */
function moduleLeaves(context: TContext, items: TItem[]): TItem[] {
  return items.flatMap((item) => {
    if (item.children.length > 0) {
      skip(context, 'folder', { sourceId: item.identifier, title: item.title });
      return moduleLeaves(context, item.children);
    }
    if (!item.ref) {
      if (item.title) skip(context, 'text_header', { sourceId: item.identifier, title: item.title });
      return [];
    }
    return [item];
  });
}

/**
 * Content not in the outline: Canvas wiki pages and quizzes go into one section after the modules; other
 * discussions, tools, assignments, quizzes and question banks are listed as skipped.
 */
async function placeOutsideModules(context: TContext, placed: Set<string>, atRoot: TPlacement) {
  const outside: TResource[] = [];
  const quizMetaFiles = new Set(
    [...context.resources.values()].flatMap((resource) =>
      resource.files.some((file) => file.endsWith('/assessment_meta.xml')) ? resource.files : []
    )
  );
  for (const resource of context.resources.values()) {
    if (placed.has(resource.identifier)) continue;
    const kind = resourceKind(resource.type);
    const isWikiPage = kind === 'webcontent' && /^wiki_content\//i.test(resource.href);
    if (context.canvas && (isWikiPage || kind === 'assessment')) {
      outside.push(resource);
    } else if (kind === 'discussion' || kind === 'lti' || kind === 'assignment' || kind === 'question_bank') {
      skip(context, kind, { sourceId: resource.identifier });
    } else if (kind === 'assessment') {
      skip(context, 'quiz', { sourceId: resource.identifier });
    } else if (
      context.canvas &&
      kind === 'associated' &&
      /^non_cc_assessments\//i.test(resource.href) &&
      !quizMetaFiles.has(resource.href)
    ) {
      skip(context, 'question_bank', { sourceId: resource.identifier });
    }
  }
  if (outside.length === 0) return;

  context.course.sections.push({ ...CANVAS_OUTSIDE_MODULES, order: atRoot.nextOrder() });
  let position = 0;
  const placement: TPlacement = { sectionSourceId: CANVAS_OUTSIDE_MODULES.sourceId, nextOrder: () => ++position };
  for (const resource of outside) {
    await placeSafely(context, placement, {
      identifier: resource.identifier,
      ref: resource.identifier,
      title: '',
      children: []
    });
  }
}

/** Files under web_resources that no module places and no imported page or quiz uses. */
function filesOutsideModules(context: TContext, placed: Set<string>) {
  const used = new Set(
    context.course.lessons.flatMap((lesson) =>
      lesson.blocks.flatMap((block) =>
        'media' in block && block.media && 'archivePath' in block.media ? [block.media.archivePath] : []
      )
    )
  );
  const prefix = context.base ? `${context.base}/web_resources/` : 'web_resources/';
  const unused = new Set<string>();
  for (const resource of context.resources.values()) {
    if (placed.has(resource.identifier) || resourceKind(resource.type) !== 'webcontent') continue;
    const resolved = resourcePath(context, resource);
    if (resolved && 'path' in resolved && resolved.path.startsWith(prefix) && !used.has(resolved.path)) {
      unused.add(resolved.path);
    }
  }

  return unused.size;
}

/** Isolates one item: content that cannot be read is reported and the rest of the export still converts. */
async function placeSafely(context: TContext, placement: TPlacement, item: TItem) {
  try {
    await placeItem(context, placement, item);
  } catch (error) {
    if (!(error instanceof MigrationConversionError)) throw error;
    skip(context, 'unreadable', { sourceId: item.ref || item.identifier, title: item.title }, error.message);
  }
}

/**
 * Converts a Common Cartridge 1.0 to 1.3 export into a migration package: one course; top-level items with
 * children become sections and their items lessons and exercises; pages become note blocks with the files they use
 * as media from the archive; web links become videos (YouTube, Vimeo) or links; QTI assessments become exercises.
 * From Canvas, quizzes use the full QTI in `non_cc_assessments`, wiki pages and quizzes outside modules go into a last
 * "Not in a module" section, and anything unpublished comes in with `released: false`. Discussions, LTI tools,
 * assignments, question banks and other content outside the outline are listed in `skipped`. Ids come from the
 * manifest and QTI item idents, except that fixed section's.
 */
export async function convertCommonCartridge(
  files: TExportFiles,
  manifestPath: string,
  options: { sourceSystem: string; manifestRoot?: TXmlNode }
): Promise<TPackage> {
  const manifest = child(options.manifestRoot ?? (await readExportXml(files, manifestPath)), 'manifest');
  if (!manifest) throw new MigrationConversionError('INVALID_EXPORT', `"${manifestPath}" has no manifest`);

  const base = posix.dirname(manifestPath) === '.' ? '' : posix.dirname(manifestPath);
  const resources = new Map<string, TResource>();
  for (const resource of children(child(manifest, 'resources'), 'resource')) {
    const identifier = attr(resource, 'identifier');
    if (!identifier || resources.has(identifier)) continue;
    resources.set(identifier, {
      identifier,
      type: attr(resource, 'type'),
      href: attr(resource, 'href'),
      files: children(resource, 'file').map((file) => attr(file, 'href'))
    });
  }

  const metadata = child(manifest, 'metadata');
  const title = lomText(metadata, 'title') || 'Imported course';
  const description = lomText(metadata, 'description');
  const course: TCourse = {
    sourceId: attr(manifest, 'identifier') || 'course',
    title,
    description: description ? `<p>${escapeText(description)}</p>` : '',
    sections: [],
    lessons: [],
    exercises: []
  };
  const webResources = base ? `${base}/web_resources` : 'web_resources';
  const context: TContext = {
    files,
    base,
    resources,
    course,
    skipped: [],
    roots: Object.fromEntries(CANVAS_FILE_ROOTS.map((root) => [root, webResources])),
    used: new Set(),
    canvas: options.sourceSystem === 'canvas' ? await readCanvasExtras(files, base) : null,
    placeholders: 0
  };

  const organization = child(child(manifest, 'organizations'), 'organization');
  let top = organization ? itemsOf(organization) : [];
  if (top.length === 1 && !top[0]!.ref && !top[0]!.title) top = top[0]!.children;

  let rootOrder = 0;
  const atRoot: TPlacement = { nextOrder: () => ++rootOrder };
  const placed = new Set<string>();
  for (const item of top) {
    if (item.ref) {
      placed.add(item.ref);
      await placeSafely(context, atRoot, item);
      continue;
    }
    const sectionSourceId = item.identifier || `section-${rootOrder + 1}`;
    course.sections.push({
      sourceId: sectionSourceId,
      title: item.title || 'Untitled module',
      order: atRoot.nextOrder()
    });
    let position = 0;
    const inSection: TPlacement = {
      sectionSourceId,
      nextOrder: () => ++position,
      held: Boolean(context.canvas?.unpublishedModules.has(item.identifier))
    };
    for (const leaf of moduleLeaves(context, item.children)) {
      placed.add(leaf.ref);
      await placeSafely(context, inSection, leaf);
    }
  }

  await placeOutsideModules(context, placed, atRoot);
  const warnings: string[] = [];
  if (context.placeholders > 0) {
    warnings.push(
      `${context.placeholders} link placeholder(s) left in the text of pages or quizzes were removed; check the text around links to other course content`
    );
  }
  const unusedFiles = context.canvas ? filesOutsideModules(context, placed) : 0;
  if (unusedFiles > 0) {
    warnings.push(
      `${unusedFiles} file(s) in the Canvas Files area are not in a module or used by a page, so they are not imported`
    );
  }

  return {
    formatVersion: 1,
    source: { system: options.sourceSystem, label: title.slice(0, 255) },
    courses: [course],
    students: [],
    skipped: context.skipped,
    ...(warnings.length > 0 ? { warnings } : {})
  };
}

/** Whether the manifest is a Common Cartridge one, by its schema name or its namespace. */
export function isCommonCartridgeManifest(root: TXmlNode) {
  const manifest = child(root, 'manifest');
  if (!manifest) return false;
  const schema = text(child(manifest, 'metadata', 'schema'))
    .trim()
    .toLowerCase();
  if (schema) return schema.includes('common cartridge');

  return Object.entries(manifest).some(([key, value]) => key.startsWith('@_xmlns') && /imscc/i.test(String(value)));
}

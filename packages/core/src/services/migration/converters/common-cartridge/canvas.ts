import { posix } from 'node:path';

import { attr, child, children, findExportFile, readExportXml, text, type TExportFiles } from '../shared';

/** What a Canvas export says beyond Common Cartridge: which modules and module items are unpublished. */
export type TCanvasExtras = { unpublishedModules: Set<string>; unpublishedItems: Set<string> };

const isUnpublished = (state: string) => state.trim().toLowerCase() === 'unpublished';

function inExport(base: string, path: string) {
  return base ? posix.join(base, path) : path;
}

export async function readCanvasExtras(files: TExportFiles, base: string): Promise<TCanvasExtras> {
  const extras: TCanvasExtras = { unpublishedModules: new Set(), unpublishedItems: new Set() };
  const path = findExportFile(files.paths, inExport(base, 'course_settings/module_meta.xml'));
  if (!path) return extras;

  for (const module of children(child(await readExportXml(files, path), 'modules'), 'module')) {
    if (isUnpublished(text(child(module, 'workflow_state')))) extras.unpublishedModules.add(attr(module, 'identifier'));
    for (const item of children(child(module, 'items'), 'item')) {
      if (isUnpublished(text(child(item, 'workflow_state')))) extras.unpublishedItems.add(attr(item, 'identifier'));
    }
  }

  return extras;
}

/** Whether a Canvas wiki page is unpublished, from the meta tag Canvas writes into its head. */
export function isUnpublishedCanvasPage(html: string) {
  const head = html.slice(0, Math.max(0, html.search(/<\/head>/i))) || html.slice(0, 4096);
  const meta = /<meta\s+name=["']workflow_state["']\s+content=["']([^"']*)["']/i.exec(head);

  return Boolean(meta && isUnpublished(meta[1]!));
}

/** A Canvas wiki page's own title, from its head. */
export function canvasPageTitle(html: string) {
  return /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() ?? '';
}

export type TCanvasQuiz = { title: string; description: string; unpublished: boolean; qtiPath: string | null };

/**
 * A Canvas quiz's settings and the full ("classic") QTI with every question type, which Canvas writes to
 * `non_cc_assessments` next to the Common Cartridge copy that holds only the portable types.
 */
export async function readCanvasQuiz(files: TExportFiles, base: string, quizId: string): Promise<TCanvasQuiz | null> {
  const metaPath = findExportFile(files.paths, inExport(base, `${quizId}/assessment_meta.xml`));
  const qtiPath = findExportFile(files.paths, inExport(base, `non_cc_assessments/${quizId}.xml.qti`));
  if (!metaPath && !qtiPath) return null;

  const quiz = metaPath ? child(await readExportXml(files, metaPath), 'quiz') : undefined;
  const assignmentState = text(child(quiz, 'assignment', 'workflow_state'));

  return {
    title: text(child(quiz, 'title')).trim(),
    description: text(child(quiz, 'description')).trim(),
    unpublished: text(child(quiz, 'available')).trim().toLowerCase() === 'false' || isUnpublished(assignmentState),
    qtiPath
  };
}

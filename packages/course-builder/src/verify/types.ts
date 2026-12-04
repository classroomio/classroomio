import type * as z from 'zod/v4';

import type { CourseBuilderRole, RoleModel } from '../llm/models';
import type { LlmRequest } from '../llm/types';

/** The one model call the checks need. Every `LlmClient` satisfies it; tests pass a fake. */
export interface StructuredCaller {
  structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }): Promise<z.infer<Schema>>;
  /** The model a role's requests run on, when the caller routes them; a request is priced at it. */
  modelFor?(role: CourseBuilderRole): RoleModel;
}

/** One block of the corpus as the checks see it. */
export interface SourceBlock {
  id: string;
  text: string;
  pageUrl: string;
  /** Every page the block sits on, when pages with identical content share it; `pageUrl` alone when unset. */
  pageUrls?: string[];
  /** Exclusion of every page holding the block, by page URL; a page not named here teaches it. */
  excludedByUrl: Record<string, string>;
  kind: string;
  stepNumber?: number;
  /** The headings the block sits under, outermost first. */
  headingPath?: string[];
  /** For steps: the ordered list they were read from, unique to the page. */
  listId?: string;
}

export type BlockLookup = ReadonlyMap<string, SourceBlock>;

export const ISSUE_KINDS = [
  'unsupported-claim',
  'wrong-key',
  'ambiguous-option',
  'wrong-order',
  'unknown-link',
  'excluded-citation',
  'missing-block',
  'unknown-name',
  'other-course'
] as const;

export type IssueKind = (typeof ISSUE_KINDS)[number];

/**
 * Issues the build report lists but repair does not act on: a name the glossary lacks is often the writer's own label,
 * and a role or area can share its name with another course.
 */
export const REPORT_ONLY_KINDS: ReadonlySet<IssueKind> = new Set<IssueKind>(['unknown-name', 'other-course']);

/**
 * A problem found in one item. `target` names the item: `lesson:<lessonKey>` or `question:<sectionKey|final|practice>#<index>`.
 */
export interface CheckIssue {
  target: string;
  kind: IssueKind;
  reason: string;
}

export function lessonTarget(lessonKey: string): string {
  return `lesson:${lessonKey}`;
}

export function questionTarget(group: string, index: number): string {
  return `question:${group}#${index}`;
}

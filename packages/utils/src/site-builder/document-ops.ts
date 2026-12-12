import {
  type TSiteBlock,
  type TSiteBlockType,
  type TSitePageDocument,
  type TSiteSection,
  type TSiteSectionStyle
} from '../validation/site';

export type TSiteBlockDraft = {
  type: TSiteBlockType;
  variant?: string;
  props?: Record<string, unknown>;
  style?: Record<string, unknown>;
};

export type TSiteInsertPosition =
  | {
      kind: 'section';
      index?: number;
      background?: 'none' | 'surface' | 'accent' | 'dark';
      paddingY?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
      width?: 'contained' | 'wide' | 'full';
      animation?: TSiteSectionStyle['animation'];
      decoration?: TSiteSectionStyle['decoration'];
    }
  | { kind: 'column'; columnId: string; index?: number };

export type TSiteBlockPatch = {
  props?: Record<string, unknown>;
  variant?: string;
  style?: Record<string, unknown>;
};

/**
 * Gives every object inside an array an `id` when it has none, so an author can send list items such as buttons or
 * FAQ entries without inventing ids. Keys the block schema does not know are stripped on validation.
 */
export function withGeneratedItemIds<T>(value: T, createId: () => string, insideArray = false): T {
  if (Array.isArray(value)) return value.map((item) => withGeneratedItemIds(item, createId, true)) as T;

  if (value === null || typeof value !== 'object') return value;

  const entries = Object.entries(value).map(([key, child]) => [key, withGeneratedItemIds(child, createId)]);
  const withIds = Object.fromEntries(entries);

  if (insideArray && !('id' in withIds)) return { id: createId(), ...withIds } as T;

  return withIds as T;
}

/**
 * The node a block draft becomes, before validation. Rejects nothing: callers validate it with the block node schema.
 */
export function buildSiteBlockNode(draft: TSiteBlockDraft, createId: () => string): unknown {
  return {
    id: createId(),
    kind: 'block',
    type: draft.type,
    ...(draft.variant === undefined ? {} : { variant: draft.variant }),
    props: withGeneratedItemIds(draft.props ?? {}, createId),
    ...(draft.style === undefined ? {} : { style: draft.style })
  };
}

function* walkBlocks(document: TSitePageDocument) {
  for (const section of document.sections) {
    for (const column of section.columns) {
      for (const block of column.blocks) yield { section, column, block };
    }
  }
}

/**
 * Finds a block and the section and column that hold it, or null.
 */
export function findSiteBlock(document: TSitePageDocument, blockId: string) {
  for (const found of walkBlocks(document)) {
    if (found.block.id === blockId) return found;
  }

  return null;
}

function clampIndex(index: number | undefined, length: number): number {
  return index === undefined ? length : Math.min(index, length);
}

/**
 * Inserts validated block nodes. `section` wraps each node in its own section starting at `index`;
 * `column` inserts them in order into an existing column. Returns null when the column does not exist.
 */
export function insertSiteBlocks(
  document: TSitePageDocument,
  blocks: TSiteBlock[],
  position: TSiteInsertPosition,
  createId: () => string
): TSitePageDocument | null {
  if (position.kind === 'section') {
    const newSections: TSiteSection[] = blocks.map((block) => ({
      id: createId(),
      kind: 'section',
      style: {
        background: position.background ?? 'none',
        paddingY: { desktop: position.paddingY ?? 'lg' },
        width: position.width ?? 'contained',
        ...(position.animation ? { animation: position.animation } : {}),
        ...(position.decoration ? { decoration: position.decoration } : {})
      },
      columns: [{ id: createId(), kind: 'column', blocks: [block] }]
    }));
    const sections = [...document.sections];

    sections.splice(clampIndex(position.index, sections.length), 0, ...newSections);

    return { ...document, sections };
  }

  let isColumnFound = false;
  const sections = document.sections.map((section) => ({
    ...section,
    columns: section.columns.map((column) => {
      if (column.id !== position.columnId) return column;

      isColumnFound = true;

      const columnBlocks = [...column.blocks];

      columnBlocks.splice(clampIndex(position.index, columnBlocks.length), 0, ...blocks);

      return { ...column, blocks: columnBlocks };
    })
  }));

  return isColumnFound ? { ...document, sections } : null;
}

/**
 * Merges a patch into one block: each `props` key replaces that prop whole and `null` removes it. Returns the node
 * to validate and the document holding it, or null when the block does not exist.
 */
export function patchSiteBlock(
  document: TSitePageDocument,
  blockId: string,
  patch: TSiteBlockPatch,
  createId: () => string
) {
  const found = findSiteBlock(document, blockId);

  if (!found) return null;

  const mergedProps: Record<string, unknown> = { ...(found.block.props as Record<string, unknown>) };

  for (const [key, value] of Object.entries(withGeneratedItemIds(patch.props ?? {}, createId))) {
    if (value === null) delete mergedProps[key];
    else mergedProps[key] = value;
  }

  const patchedBlock = {
    ...found.block,
    props: mergedProps,
    ...(patch.variant === undefined ? {} : { variant: patch.variant }),
    ...(patch.style === undefined ? {} : { style: patch.style })
  };
  const sections = document.sections.map((section) => ({
    ...section,
    columns: section.columns.map((column) => ({
      ...column,
      blocks: column.blocks.map((block) => (block.id === blockId ? patchedBlock : block))
    }))
  })) as TSiteSection[];

  return { block: patchedBlock, document: { ...document, sections } };
}

/**
 * Removes one block, and its section when that leaves every column of the section empty. Returns null when the block
 * does not exist.
 */
export function removeSiteBlock(document: TSitePageDocument, blockId: string): TSitePageDocument | null {
  if (!findSiteBlock(document, blockId)) return null;

  const sections = document.sections
    .map((section) => ({
      ...section,
      columns: section.columns.map((column) => ({
        ...column,
        blocks: column.blocks.filter((block) => block.id !== blockId)
      }))
    }))
    .filter((section, index) => {
      const hadBlock = document.sections[index]!.columns.some((column) =>
        column.blocks.some((block) => block.id === blockId)
      );

      return !hadBlock || section.columns.some((column) => column.blocks.length > 0);
    });

  return { ...document, sections };
}

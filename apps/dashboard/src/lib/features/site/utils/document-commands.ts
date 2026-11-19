import {
  SITE_BLOCK_DEFINITIONS,
  SITE_DOCUMENT_VERSION,
  SITE_SECTION_COLUMNS_MAX,
  type TSiteBlock,
  type TSiteBlockType,
  type TSiteBreakpoint,
  type TSiteColumn,
  type TSitePageDocument,
  type TSiteSection
} from '@cio/utils/validation/site';
import type { InsertTarget, NodeLocation, SiteStyleKey } from './types';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_LENGTH = 12;

export function createNodeId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_LENGTH));

  return Array.from(bytes, (byte) => ID_ALPHABET[byte % ID_ALPHABET.length]).join('');
}

export function createEmptyDocument(): TSitePageDocument {
  return { version: SITE_DOCUMENT_VERSION, sections: [] };
}

export function createBlock(type: TSiteBlockType, variant?: string): TSiteBlock {
  const definition = SITE_BLOCK_DEFINITIONS[type];
  const props = structuredClone(definition.defaultProps);

  return { id: createNodeId(), kind: 'block', type, ...(variant ? { variant } : {}), props } as TSiteBlock;
}

export function createSection(columnCount = 1, blocks: TSiteBlock[] = []): TSiteSection {
  const count = Math.min(Math.max(columnCount, 1), SITE_SECTION_COLUMNS_MAX);
  const columns: TSiteColumn[] = Array.from({ length: count }, (_, index) => ({
    id: createNodeId(),
    kind: 'column',
    blocks: index === 0 ? blocks : []
  }));

  return {
    id: createNodeId(),
    kind: 'section',
    style: { background: 'none', paddingY: { desktop: 'md' }, width: 'contained' },
    columns
  };
}

export function findNode(document: TSitePageDocument, id: string): NodeLocation | null {
  for (const [sectionIndex, section] of document.sections.entries()) {
    if (section.id === id) return { kind: 'section', node: section, sectionIndex };

    for (const [columnIndex, column] of section.columns.entries()) {
      if (column.id === id) return { kind: 'column', node: column, sectionIndex, columnIndex };

      for (const [blockIndex, block] of column.blocks.entries()) {
        if (block.id === id) return { kind: 'block', node: block, sectionIndex, columnIndex, blockIndex };
      }
    }
  }

  return null;
}

export function getParentId(document: TSitePageDocument, id: string): string | null {
  const location = findNode(document, id);

  if (!location || location.kind === 'section') return null;

  const section = document.sections[location.sectionIndex];

  return location.kind === 'column' ? section.id : section.columns[location.columnIndex].id;
}

export function listBlocks(document: TSitePageDocument): TSiteBlock[] {
  return document.sections.flatMap((section) => section.columns.flatMap((column) => column.blocks));
}

function mapColumn(
  document: TSitePageDocument,
  columnId: string,
  update: (column: TSiteColumn) => TSiteColumn
): TSitePageDocument {
  return {
    ...document,
    sections: document.sections.map((section) =>
      section.columns.some((column) => column.id === columnId)
        ? { ...section, columns: section.columns.map((column) => (column.id === columnId ? update(column) : column)) }
        : section
    )
  };
}

function mapSection(
  document: TSitePageDocument,
  sectionId: string,
  update: (section: TSiteSection) => TSiteSection
): TSitePageDocument {
  return {
    ...document,
    sections: document.sections.map((section) => (section.id === sectionId ? update(section) : section))
  };
}

function clampIndex(index: number, length: number): number {
  return Math.min(Math.max(index, 0), length);
}

function insertAt<TItem>(items: TItem[], index: number, item: TItem): TItem[] {
  const at = clampIndex(index, items.length);

  return [...items.slice(0, at), item, ...items.slice(at)];
}

function removeAt<TItem>(items: TItem[], index: number): TItem[] {
  return [...items.slice(0, index), ...items.slice(index + 1)];
}

export function insertSection(document: TSitePageDocument, section: TSiteSection, index: number): TSitePageDocument {
  return { ...document, sections: insertAt(document.sections, index, section) };
}

export function insertBlock(document: TSitePageDocument, block: TSiteBlock, target: InsertTarget): TSitePageDocument {
  if ('sectionIndex' in target) return insertSection(document, createSection(1, [block]), target.sectionIndex);

  return mapColumn(document, target.columnId, (column) => ({
    ...column,
    blocks: insertAt(column.blocks, target.index, block)
  }));
}

export function deleteNode(document: TSitePageDocument, id: string): TSitePageDocument {
  const location = findNode(document, id);

  if (!location) return document;

  if (location.kind === 'section') return { ...document, sections: removeAt(document.sections, location.sectionIndex) };

  if (location.kind === 'block') {
    const columnId = document.sections[location.sectionIndex].columns[location.columnIndex].id;

    return mapColumn(document, columnId, (column) => ({
      ...column,
      blocks: removeAt(column.blocks, location.blockIndex)
    }));
  }

  const section = document.sections[location.sectionIndex];

  if (section.columns.length <= 1) return document;

  const { layout: _layout, ...rest } = section;

  return mapSection(document, section.id, () => ({
    ...rest,
    columns: removeAt(section.columns, location.columnIndex)
  }));
}

/**
 * Moves a section to `target.sectionIndex` or a block into a column (or into a new section). The index is the final
 * position after the node is lifted out, so moving within one list never needs an off-by-one correction.
 */
export function moveNode(document: TSitePageDocument, id: string, target: InsertTarget): TSitePageDocument {
  const location = findNode(document, id);

  if (!location || location.kind === 'column') return document;

  if (location.kind === 'section') {
    if (!('sectionIndex' in target)) return document;

    const without = removeAt(document.sections, location.sectionIndex);

    return { ...document, sections: insertAt(without, target.sectionIndex, location.node) };
  }

  if ('columnId' in target) {
    const targetLocation = findNode(document, target.columnId);

    if (!targetLocation || targetLocation.kind !== 'column') return document;
  }

  const lifted = deleteNode(document, id);

  return insertBlock(lifted, location.node, target);
}

function cloneWithNewIds<TNode extends { id: string }>(node: TNode): TNode {
  const clone = structuredClone(node) as unknown as Record<string, unknown>;

  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);

    if (value === null || typeof value !== 'object') return;

    const record = value as Record<string, unknown>;

    if (typeof record.id === 'string') record.id = createNodeId();

    Object.values(record).forEach(visit);
  };

  visit(clone);

  return clone as unknown as TNode;
}

export function duplicateNode(
  document: TSitePageDocument,
  id: string
): { document: TSitePageDocument; newId: string } | null {
  const location = findNode(document, id);

  if (!location || location.kind === 'column') return null;

  if (location.kind === 'section') {
    const copy = cloneWithNewIds(location.node);

    return { document: insertSection(document, copy, location.sectionIndex + 1), newId: copy.id };
  }

  const copy = cloneWithNewIds(location.node);
  const columnId = document.sections[location.sectionIndex].columns[location.columnIndex].id;

  return {
    document: mapColumn(document, columnId, (column) => ({
      ...column,
      blocks: insertAt(column.blocks, location.blockIndex + 1, copy)
    })),
    newId: copy.id
  };
}

function setAtPath(value: unknown, segments: string[], next: unknown): unknown {
  if (segments.length === 0) return next;

  const [head, ...rest] = segments;

  if (Array.isArray(value)) {
    const index = Number(head);
    const copy = [...value];

    copy[index] = setAtPath(value[index], rest, next);

    return copy;
  }

  const record = (value ?? {}) as Record<string, unknown>;
  const child = setAtPath(record[head], rest, next);

  if (child === undefined) {
    const { [head]: _removed, ...remaining } = record;

    return remaining;
  }

  return { ...record, [head]: child };
}

function mapBlock(
  document: TSitePageDocument,
  id: string,
  update: (block: TSiteBlock) => TSiteBlock
): TSitePageDocument {
  const location = findNode(document, id);

  if (!location || location.kind !== 'block') return document;

  const columnId = document.sections[location.sectionIndex].columns[location.columnIndex].id;

  return mapColumn(document, columnId, (column) => ({
    ...column,
    blocks: column.blocks.map((block) => (block.id === id ? update(block) : block))
  }));
}

/**
 * Sets one prop by its dotted path inside the block's props, for example `query.source` or `items.2.title`.
 * An `undefined` value removes the key.
 */
export function setBlockProp(
  document: TSitePageDocument,
  blockId: string,
  path: string,
  value: unknown
): TSitePageDocument {
  return mapBlock(
    document,
    blockId,
    (block) => ({ ...block, props: setAtPath(block.props, path.split('.'), value) }) as TSiteBlock
  );
}

export function setBlockVariant(
  document: TSitePageDocument,
  blockId: string,
  variant: string | undefined
): TSitePageDocument {
  return mapBlock(document, blockId, (block) => {
    const { variant: _variant, ...rest } = block;

    return (variant ? { ...rest, variant } : rest) as TSiteBlock;
  });
}

type StyledNode = { style?: Record<string, unknown>; layout?: Record<string, string> };

function applyStyle(
  node: StyledNode,
  key: SiteStyleKey,
  value: unknown,
  breakpoint: TSiteBreakpoint,
  columnCount: number
): StyledNode {
  if (key === 'layout') {
    const layout = { ...(node.layout ?? {}) } as Record<string, string | undefined>;

    if (value === undefined) delete layout[breakpoint];
    else layout[breakpoint] = value as string;

    if (Object.keys(layout).length === 0) {
      const { layout: _layout, ...rest } = node;

      return rest;
    }

    const equalTracks = Array.from({ length: columnCount }, () => '1fr').join(' ');

    return { ...node, layout: { desktop: equalTracks, ...layout } } as StyledNode;
  }

  const style = { ...(node.style ?? {}) };

  if (key === 'paddingY') {
    const paddingY = { ...((style.paddingY as Record<string, unknown> | undefined) ?? { desktop: 'none' }) };

    if (value === undefined && breakpoint !== 'desktop') delete paddingY[breakpoint];
    else paddingY[breakpoint] = value;

    style.paddingY = paddingY;
  } else if (value === undefined) {
    delete style[key];
  } else {
    style[key] = value;
  }

  return { ...node, style };
}

/**
 * Sets one style value on a section or block. `paddingY` and a section's `layout` are per-breakpoint: the desktop value
 * is the base and tablet and mobile are overrides, removed by passing `undefined`.
 */
export function setNodeStyle(
  document: TSitePageDocument,
  id: string,
  key: SiteStyleKey,
  value: unknown,
  breakpoint: TSiteBreakpoint = 'desktop'
): TSitePageDocument {
  const location = findNode(document, id);

  if (!location) return document;

  if (location.kind === 'section') {
    return mapSection(
      document,
      id,
      (section) => applyStyle(section as StyledNode, key, value, breakpoint, section.columns.length) as TSiteSection
    );
  }

  if (location.kind !== 'block' || key === 'layout') return document;

  return mapBlock(document, id, (block) => {
    const styled = applyStyle(block as StyledNode, key, value, breakpoint, 1) as TSiteBlock;

    if (styled.style && Object.keys(styled.style).length === 0) {
      const { style: _style, ...rest } = styled;

      return rest as TSiteBlock;
    }

    return styled;
  });
}

function mapAnyNode<TKey extends 'hidden' | 'anchor'>(
  document: TSitePageDocument,
  id: string,
  key: TKey,
  value: unknown
): TSitePageDocument {
  const location = findNode(document, id);

  if (!location) return document;

  const apply = <TNode extends object>(node: TNode): TNode => {
    if (value === undefined) {
      const { [key]: _removed, ...rest } = node as Record<string, unknown>;

      return rest as TNode;
    }

    return { ...node, [key]: value };
  };

  if (location.kind === 'section') return mapSection(document, id, apply);

  if (location.kind === 'column') return mapColumn(document, id, apply);

  return mapBlock(document, id, apply);
}

export function setNodeHidden(
  document: TSitePageDocument,
  id: string,
  breakpoint: TSiteBreakpoint,
  hidden: boolean
): TSitePageDocument {
  const location = findNode(document, id);

  if (!location) return document;

  const next = { ...(location.node.hidden ?? {}) } as Partial<Record<TSiteBreakpoint, boolean>>;

  if (hidden) next[breakpoint] = true;
  else delete next[breakpoint];

  return mapAnyNode(document, id, 'hidden', Object.keys(next).length > 0 ? next : undefined);
}

export function setNodeAnchor(document: TSitePageDocument, id: string, anchor: string | undefined): TSitePageDocument {
  return mapAnyNode(document, id, 'anchor', anchor || undefined);
}

/**
 * Resizes a section to `count` columns. Blocks of removed columns move into the last kept column and a custom layout
 * is dropped because its tracks no longer match.
 */
export function setSectionColumnCount(
  document: TSitePageDocument,
  sectionId: string,
  count: number
): TSitePageDocument {
  const target = Math.min(Math.max(count, 1), SITE_SECTION_COLUMNS_MAX);

  return mapSection(document, sectionId, (section) => {
    if (section.columns.length === target) return section;

    const { layout: _layout, ...rest } = section;

    if (section.columns.length < target) {
      const added: TSiteColumn[] = Array.from({ length: target - section.columns.length }, () => ({
        id: createNodeId(),
        kind: 'column',
        blocks: []
      }));

      return { ...rest, columns: [...section.columns, ...added] };
    }

    const kept = section.columns.slice(0, target);
    const overflow = section.columns.slice(target).flatMap((column) => column.blocks);
    const last = kept[kept.length - 1];

    return { ...rest, columns: [...kept.slice(0, -1), { ...last, blocks: [...last.blocks, ...overflow] }] };
  });
}

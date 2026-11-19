import type { TSiteBlockType } from '@cio/utils/validation/site';

export type LibraryGroupId = 'layout' | 'basic' | 'marketing' | 'academy' | 'course-template';

export type LibraryBlockSource = {
  type: TSiteBlockType;
  category: Exclude<LibraryGroupId, 'layout'>;
  plan: 'basic' | 'paid';
  icon: string;
  label: string;
};

export type LibraryTile =
  | { id: string; kind: 'block'; blockType: TSiteBlockType; name: string; icon: string; isLocked: boolean }
  | { id: string; kind: 'layout'; columns: number; name: string };

export type LibraryGroup = { id: LibraryGroupId; tiles: LibraryTile[] };

export const LIBRARY_LAYOUT_COLUMNS = [1, 2, 3, 4] as const;

const HIDDEN_BLOCK_TYPES: readonly TSiteBlockType[] = ['posts'];

const BLOCK_GROUP_ORDER: readonly Exclude<LibraryGroupId, 'layout'>[] = [
  'basic',
  'marketing',
  'academy',
  'course-template'
];

type LibraryInput = {
  blocks: readonly LibraryBlockSource[];
  query: string;
  showCourseTemplateBlocks: boolean;
  isPaid: boolean;
  translate: (key: string, values?: Record<string, number>) => string;
  translateBlockName: (label: string) => string;
};

/**
 * Builds the Add panel's groups: the layout tiles first, then one group per block category. A search keeps only the
 * tiles whose name contains the query and drops empty groups. Course template blocks appear only on the course page
 * template, and blocks that are not released yet never appear.
 */
export function buildLibraryGroups(input: LibraryInput): LibraryGroup[] {
  const needle = input.query.trim().toLowerCase();
  const matches = (name: string) => needle === '' || name.toLowerCase().includes(needle);

  const layoutTiles: LibraryTile[] = LIBRARY_LAYOUT_COLUMNS.map((columns) => ({
    id: `layout-${columns}`,
    kind: 'layout' as const,
    columns,
    name:
      columns === 1
        ? input.translate('site.rail.add.layout.section')
        : input.translate('site.rail.add.layout.columns', { count: columns })
  })).filter((tile) => matches(tile.name));

  const groups: LibraryGroup[] = [{ id: 'layout', tiles: layoutTiles }];

  for (const category of BLOCK_GROUP_ORDER) {
    if (category === 'course-template' && !input.showCourseTemplateBlocks) continue;

    const tiles: LibraryTile[] = input.blocks
      .filter((block) => block.category === category && !HIDDEN_BLOCK_TYPES.includes(block.type))
      .map((block) => ({
        id: `block-${block.type}`,
        kind: 'block' as const,
        blockType: block.type,
        name: input.translateBlockName(block.label),
        icon: block.icon,
        isLocked: block.plan === 'paid' && !input.isPaid
      }))
      .filter((tile) => matches(tile.name));

    groups.push({ id: category, tiles });
  }

  return groups.filter((group) => group.tiles.length > 0);
}

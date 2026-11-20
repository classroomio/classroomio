import * as z from 'zod';

import {
  SITE_BLOCK_DEFINITIONS,
  SITE_BLOCK_TYPES,
  SITE_BUTTON_VARIANTS,
  SITE_LINK_KINDS,
  type TSiteBlockType
} from '../validation/site';

type JsonSchemaNode = {
  type?: string;
  enum?: unknown[];
  const?: unknown;
  properties?: Record<string, JsonSchemaNode>;
  required?: string[];
  items?: JsonSchemaNode;
  anyOf?: JsonSchemaNode[];
  oneOf?: JsonSchemaNode[];
  additionalProperties?: boolean | JsonSchemaNode;
};

const MAX_RENDER_DEPTH = 6;

function getVariants(node: JsonSchemaNode): JsonSchemaNode[] | undefined {
  return node.oneOf ?? node.anyOf;
}

function isLinkSchema(node: JsonSchemaNode): boolean {
  const variants = getVariants(node);

  return (
    variants !== undefined &&
    variants.length === SITE_LINK_KINDS.length &&
    variants.every((variant) => variant.properties?.kind?.const !== undefined && variant.properties.value)
  );
}

function isImageSchema(node: JsonSchemaNode): boolean {
  return (
    node.properties?.url !== undefined && node.properties.alt !== undefined && node.properties.assetId !== undefined
  );
}

function isButtonSchema(node: JsonSchemaNode): boolean {
  return (
    node.properties?.label !== undefined && node.properties.link !== undefined && isLinkSchema(node.properties.link)
  );
}

function renderNode(node: JsonSchemaNode, depth: number): string {
  if (isLinkSchema(node)) return 'Link';

  if (isImageSchema(node)) return 'Image';

  if (isButtonSchema(node)) return 'Button';

  if (node.const !== undefined) return JSON.stringify(node.const);

  if (node.enum) return node.enum.map((value) => JSON.stringify(value).replace(/^"|"$/g, '')).join('|');

  const variants = getVariants(node);

  if (variants) {
    const rendered = variants.map((variant) => renderNode(variant, depth));

    return [...new Set(rendered)].join('|');
  }

  if (node.type === 'array') return `[${renderNode(node.items ?? {}, depth + 1)}]`;

  if (node.type === 'object' && node.properties) {
    if (depth >= MAX_RENDER_DEPTH) return 'object';

    return `{${renderProperties(node, depth + 1, true)}}`;
  }

  if (node.type === 'object') return 'object';

  if (node.type === 'integer' || node.type === 'number') return 'number';

  return node.type ?? 'any';
}

function renderProperties(node: JsonSchemaNode, depth: number, markOptional: boolean): string {
  const required = new Set(node.required ?? []);

  return Object.entries(node.properties ?? {})
    .filter(([name]) => name !== 'id')
    .map(([name, child]) => {
      const optionalMark = markOptional && !required.has(name) ? '?' : '';
      const rendered = renderNode(child, depth);

      return rendered === 'string' ? `${name}${optionalMark}` : `${name}${optionalMark}: ${rendered}`;
    })
    .join(', ');
}

/**
 * One line per block type: its category, plan, layout variants and props, derived from the block registry so the
 * description cannot drift from what the API validates. Top-level props are all optional.
 */
export function describeSiteBlockType(type: TSiteBlockType): string {
  const definition = SITE_BLOCK_DEFINITIONS[type];
  const schema = z.toJSONSchema(definition.propsSchema, { io: 'input', unrepresentable: 'any' }) as JsonSchemaNode;
  const traits = [
    definition.category,
    ...(definition.plan === 'paid' ? ['paid plan'] : []),
    ...(definition.variants.length > 0 ? [`variants: ${definition.variants.join('|')}`] : [])
  ];
  const props = renderProperties(schema, 0, false);

  return `${type} (${traits.join('; ')}): ${props || 'no props'}`;
}

/**
 * Compact reference of every site block type and its props, for AI tool descriptions.
 */
export function describeSiteBlockCatalog(): string {
  const legend = [
    'Props without a type are strings. Top-level props are all optional; item ids are generated.',
    `Link = {kind: ${SITE_LINK_KINDS.join('|')}, value: string}; page values are paths without a leading slash and course values are course slugs.`,
    'Image = {url: https or root-relative URL, alt?: string, assetId?: uuid}.',
    `Button = {label, link: Link, variant?: ${SITE_BUTTON_VARIANTS.join('|')}, icon?}.`,
    'Text props take plain text; rich-text html takes p, strong, em, a, ul, ol, li and br only.'
  ];

  return [...legend, ...SITE_BLOCK_TYPES.map(describeSiteBlockType)].join('\n');
}

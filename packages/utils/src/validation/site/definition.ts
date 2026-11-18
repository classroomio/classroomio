import * as z from 'zod';

import { ZSiteBlockStyle, ZSiteNodeBase } from './node';

export const SITE_BLOCK_CATEGORIES = ['basic', 'marketing', 'academy', 'course-template'] as const;
export type TSiteBlockCategory = (typeof SITE_BLOCK_CATEGORIES)[number];

export const SITE_BLOCK_PLANS = ['basic', 'paid'] as const;
export type TSiteBlockPlan = (typeof SITE_BLOCK_PLANS)[number];

interface SiteBlockDefinitionInput<TKey extends string, TSchema extends z.ZodType<Record<string, unknown>>> {
  key: TKey;
  category: TSiteBlockCategory;
  plan: TSiteBlockPlan;
  /** Look-alike layouts of the same block, stored on the node as `variant`. Empty when the block has one layout. */
  variants: readonly string[];
  /** Validates `props` on every write. Every field is optional or defaulted so `{}` parses to the block's starting props. */
  propsSchema: TSchema;
  /** Removes author-only fields before a block reaches an anonymous visitor. Defaults to the props as stored. */
  toPublicProps?: (props: z.output<TSchema>) => Record<string, unknown>;
}

/**
 * Declares one block type: its props contract, starting props and the node schema the document validates it with.
 */
export function defineSiteBlock<const TKey extends string, TSchema extends z.ZodType<Record<string, unknown>>>(
  input: SiteBlockDefinitionInput<TKey, TSchema>
) {
  const variants = input.variants;
  const nodeSchema = ZSiteNodeBase.extend({
    kind: z.literal('block'),
    type: z.literal(input.key),
    variant: z.string().max(40).optional(),
    props: input.propsSchema,
    style: ZSiteBlockStyle.optional()
  }).superRefine((node, ctx) => {
    if (node.variant === undefined || variants.includes(node.variant)) return;

    ctx.addIssue({ code: 'custom', path: ['variant'], message: `Unknown variant for ${input.key}` });
  });

  return {
    key: input.key,
    category: input.category,
    plan: input.plan,
    variants,
    propsSchema: input.propsSchema,
    defaultProps: input.propsSchema.parse({}) as z.output<TSchema>,
    toPublicProps: (input.toPublicProps ?? ((props) => props)) as (props: z.output<TSchema>) => Record<string, unknown>,
    nodeSchema
  };
}

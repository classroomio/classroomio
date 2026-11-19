const BLOCK_LABEL_PREFIX = 'site.block.';

/**
 * Maps a label key from the block registry or an inspector field descriptor onto its dashboard translation key.
 * Dots after the block type become underscores, so a field such as `stats` and its item field `stats.item.value`
 * can both exist in the nested translation file: `site.block.hero.stats.item.value` becomes
 * `site.blocks.hero.stats_item_value`.
 */
export function toSiteBlockTranslationKey(label: string): string {
  if (!label.startsWith(BLOCK_LABEL_PREFIX)) return label;

  const [type, ...rest] = label.slice(BLOCK_LABEL_PREFIX.length).split('.');

  return `site.blocks.${type}.${rest.join('_')}`;
}

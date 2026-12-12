<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import { SITE_BLOCK_COMPONENTS } from '@cio/ui/custom/site-builder';
  import type { TSiteBlock } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import { toSiteBlockTranslationKey } from '../../../utils/labels';
  import SelectControl from '../controls/select-control.svelte';
  import BlockFields from './block-fields.svelte';

  interface Props {
    block: TSiteBlock;
  }

  const DEFAULT_VARIANT = '__default';

  let { block }: Props = $props();

  const session = getSiteEditorContext();

  const entry = $derived(SITE_BLOCK_COMPONENTS[block.type]);
  const variantOptions = $derived([
    { value: DEFAULT_VARIANT, label: $t('site.inspector.variant_default') },
    ...entry.variants.map((variant) => ({
      value: variant,
      label: $t(toSiteBlockTranslationKey(`site.block.${block.type}.variant.option.${variant}`))
    }))
  ]);

  function handleVariantChange(variant: string) {
    session.store?.setVariant(block.id, variant === DEFAULT_VARIANT ? undefined : variant);
  }
</script>

{#if entry.variants.length > 0}
  <Field.Field>
    <Field.Label>{$t('site.inspector.variant')}</Field.Label>
    <SelectControl
      value={block.variant ?? DEFAULT_VARIANT}
      options={variantOptions}
      ariaLabel={$t('site.inspector.variant')}
      onchange={handleVariantChange}
    />
  </Field.Field>
{/if}

<BlockFields {block} group="content" />

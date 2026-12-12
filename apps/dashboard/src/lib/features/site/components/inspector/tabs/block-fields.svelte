<script lang="ts">
  import { SITE_BLOCK_COMPONENTS } from '@cio/ui/custom/site-builder';
  import type { TSiteBlock } from '@cio/utils/validation/site';

  import { getSiteEditorContext } from '../../../editor/editor-context';
  import { getFieldsByGroup, isFieldVisible, type InspectorTab } from '../inspector-utils';
  import FieldRenderer from '../fields/field-renderer.svelte';

  interface Props {
    block: TSiteBlock;
    group: InspectorTab;
  }

  let { block, group }: Props = $props();

  const session = getSiteEditorContext();

  const fields = $derived(getFieldsByGroup(SITE_BLOCK_COMPONENTS[block.type].inspector, group));

  function writeProp(path: string, value: unknown) {
    session.store?.setProp(block.id, path, value);
  }
</script>

{#each fields as field (field.key)}
  {#if isFieldVisible(field, block.props)}
    <FieldRenderer {field} scope={block.props} blockId={block.id} write={writeProp} />
  {/if}
{/each}

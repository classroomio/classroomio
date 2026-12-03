<script lang="ts">
  import { BlockStack, type BlockStackBlock } from '@cio/ui/custom/block-stack';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    blocks: BlockStackBlock[];
  }

  let { blocks }: Props = $props();
</script>

<aside
  class="ui:bg-background flex min-w-0 items-center justify-center px-6 pt-2 pb-20 lg:sticky lg:top-0 lg:h-screen lg:px-[4vw] lg:pt-20 lg:pb-16"
  data-testid="onboarding-preparing-blocks"
>
  <BlockStack
    {blocks}
    variant="notch"
    size="lg"
    animate="drop"
    ariaLabel={$t('onboarding.v2.preparing.blocks_label')}
    class="w-full max-w-[360px]"
  />
</aside>

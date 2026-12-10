<script lang="ts">
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import { Button } from '@cio/ui/base/button';
  import * as EmptyBase from '@cio/ui/base/empty';
  import { MachineZapierNoZaps } from '@cio/ui/custom/animation';

  import { ZAPIER_URLS } from '$features/automation/utils/zapier-utils';
  import { t } from '$lib/utils/functions/translations';

  const T = 'automation.zapier.zaps_empty';
</script>

<EmptyBase.Root class="ui:border-border w-full border border-dashed" data-testid="zapier-zaps-empty">
  <EmptyBase.Header>
    <EmptyBase.Media class="mb-3 w-full max-sm:hidden" style="--machine-face: var(--background)">
      <MachineZapierNoZaps class="mx-auto h-56 w-full max-w-[400px]" />
    </EmptyBase.Media>
    <EmptyBase.Title>{$t(`${T}.title`)}</EmptyBase.Title>
  </EmptyBase.Header>
  <EmptyBase.Content>
    <Button href={ZAPIER_URLS.editor} target="_blank" rel="noopener noreferrer" testId="zapier-empty-create-zap">
      {$t('automation.zapier.create_zap')}
      <ArrowUpRightIcon size={16} />
    </Button>
  </EmptyBase.Content>
</EmptyBase.Root>

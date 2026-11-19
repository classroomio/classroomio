<script lang="ts">
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { t } from '$lib/utils/functions/translations';
  import type { SiteFormSubmission } from '../../utils/types';
  import { formatFullDate, humanizeFieldKey } from './manage-utils';

  interface Props {
    submission: SiteFormSubmission;
    pageTitle: string;
    onClose: () => void;
  }

  let { submission, pageTitle, onClose }: Props = $props();

  const fieldEntries = $derived(Object.entries(submission.fields));
</script>

<Dialog.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
  <Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{$t('site.forms.detail.title')}</Dialog.Title>
      <Dialog.Description>{formatFullDate(submission.createdAt)}</Dialog.Description>
    </Dialog.Header>

    <dl class="grid gap-4">
      {#each fieldEntries as [fieldKey, value] (fieldKey)}
        <div class="grid gap-1">
          <dt class="ui:text-muted-foreground text-xs font-medium tracking-wide uppercase">
            {humanizeFieldKey(fieldKey)}
          </dt>
          <dd class="text-sm break-words whitespace-pre-wrap">
            {#if typeof value === 'boolean'}
              <Badge variant={value ? 'success' : 'secondary'}>
                {value ? $t('site.forms.detail.yes') : $t('site.forms.detail.no')}
              </Badge>
            {:else}
              {value}
            {/if}
          </dd>
        </div>
      {/each}

      <div class="ui:border-border grid gap-1 border-t pt-4">
        <dt class="ui:text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {$t('site.forms.detail.page')}
        </dt>
        <dd class="text-sm">{pageTitle}</dd>
      </div>
    </dl>

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={onClose}>{$t('site.manage.actions.close')}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import { Input } from '@cio/ui/base/input';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';

  import { accountApi } from '$features/account/api/account.svelte';
  import type { AccountOrganization } from '$features/account/utils/types';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    open: boolean;
    onCreated?: (organization: AccountOrganization) => void;
  }

  let { open = $bindable(), onCreated }: Props = $props();

  let formName = $state('');
  let formSiteName = $state('');

  function resetForm() {
    formName = '';
    formSiteName = '';
    accountApi.clearError('name');
    accountApi.clearError('siteName');
  }

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      resetForm();
    }
  }

  async function onCreate() {
    const result = await accountApi.createOrganization({ name: formName, siteName: formSiteName });
    if (!result) return;

    handleOpenChange(false);
    onCreated?.(result.data);
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>{$t('account.organizations.create_modal_title')}</Dialog.Title>
    </Dialog.Header>

    <Field.Group>
      <Field.Field>
        <Field.Label>{$t('account.organizations.name_label')}</Field.Label>
        <Input bind:value={formName} oninput={() => accountApi.clearError('name')} />
        {#if accountApi.errors.name}
          <Field.Error>{accountApi.errors.name}</Field.Error>
        {/if}
      </Field.Field>

      <Field.Field>
        <Field.Label>{$t('account.organizations.site_name_label')}</Field.Label>
        <Input bind:value={formSiteName} oninput={() => accountApi.clearError('siteName')} />
        {#if accountApi.errors.siteName}
          <Field.Error>{accountApi.errors.siteName}</Field.Error>
        {/if}
      </Field.Field>
    </Field.Group>

    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={() => handleOpenChange(false)}>
        {$t('account.organizations.cancel')}
      </Button>
      <Button size="sm" onclick={onCreate} loading={accountApi.isLoading} disabled={accountApi.isLoading}>
        {$t('account.organizations.create_modal_submit')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<script lang="ts">
  import { automationApi } from '$features/automation/api/automation.svelte';
  import {
    DEFAULT_API_KEY_SCOPE_SELECTION,
    getApiKeyAccessBadges,
    getApiKeyScopes,
    getMaskedAutomationSecret,
    getPublicApiCurlSnippet,
    getPublicApiGoSnippet,
    getPublicApiJavaScriptSnippet,
    getPublicApiPythonSnippet,
    PUBLIC_API_DOCS_URL,
    setDataPiiScope,
    setDataReadScope
  } from '$features/automation/utils/automation-utils';
  import type { ApiKeyScopeSelection } from '$features/automation/utils/types';
  import KeySecretDialog from '$features/automation/components/key-secret-dialog.svelte';
  import { hasPublicApiAccess, isOrgAdmin } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { PUBLIC_IS_SELFHOSTED } from '$env/static/public';
  import * as Alert from '@cio/ui/base/alert';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as Code from '@cio/ui/custom/code';
  import { Empty } from '@cio/ui/custom/empty';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as Field from '@cio/ui/base/field';
  import * as Table from '@cio/ui/base/table';
  import * as Tabs from '@cio/ui/base/tabs';
  import { InputField } from '@cio/ui/custom/input-field';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { UpgradeBanner } from '$features/ui';
  import CodeIcon from '@lucide/svelte/icons/code';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import KeyIcon from '@lucide/svelte/icons/key';
  import PlusIcon from '@lucide/svelte/icons/plus';

  let activeSetupTab = $state('curl');
  let generatedSecret = $state<string | null>(null);
  let isCreateKeyModalOpen = $state(false);
  let isSecretDialogOpen = $state(false);
  let keyLabel = $state('');
  const scopeSelection = $state<ApiKeyScopeSelection>({ ...DEFAULT_API_KEY_SCOPE_SELECTION });

  const selectedScopes = $derived(getApiKeyScopes(scopeSelection));
  const canCreateKey = $derived(keyLabel.trim().length > 0 && selectedScopes.length > 0 && !automationApi.isLoading);
  const upgradeMessageKey = $derived(
    PUBLIC_IS_SELFHOSTED === 'true' ? 'upgrade.enterprise_required' : 'upgrade.public_api_required'
  );

  function resetCreateKeyModal() {
    keyLabel = '';
    Object.assign(scopeSelection, DEFAULT_API_KEY_SCOPE_SELECTION);
    automationApi.resetErrors();
  }

  function onDataReadChange(checked: boolean) {
    Object.assign(scopeSelection, setDataReadScope(scopeSelection, checked));
  }

  function onDataPiiChange(checked: boolean) {
    Object.assign(scopeSelection, setDataPiiScope(scopeSelection, checked));
  }

  function openCreateKeyModal() {
    if (!$hasPublicApiAccess) {
      snackbar.error(upgradeMessageKey);
      return;
    }
    resetCreateKeyModal();
    isCreateKeyModalOpen = true;
  }

  async function onGenerateKey() {
    if (!$hasPublicApiAccess) return;
    const result = await automationApi.createKey('api', keyLabel, selectedScopes);
    if (!result) return;

    generatedSecret = automationApi.generatedSecret;
    automationApi.clearGeneratedSecret();
    isCreateKeyModalOpen = false;
    resetCreateKeyModal();
    isSecretDialogOpen = true;
  }

  async function onRevokeKey(keyId: string) {
    if (!$hasPublicApiAccess) return;
    if (!confirm(t.get('automation.keys.revoke_confirm'))) return;
    await automationApi.revokeKey(keyId);
  }

  async function onRotateKey(keyId: string) {
    if (!$hasPublicApiAccess) return;
    if (!confirm(t.get('automation.keys.rotate_confirm'))) return;
    await automationApi.rotateKey(keyId);
    generatedSecret = automationApi.generatedSecret;
    automationApi.clearGeneratedSecret();
    isSecretDialogOpen = generatedSecret !== null;
  }

  const apiKeys = $derived(automationApi.keys.filter((key) => key.type === 'api'));
  const hasActiveApiKey = $derived(apiKeys.some((key) => !key.revokedAt));
</script>

<Field.Group class="mx-auto w-full space-y-2">
  <UpgradeBanner visible={!$hasPublicApiAccess}>{$t(upgradeMessageKey)}</UpgradeBanner>

  {#if !$isOrgAdmin}
    <Alert.Callout
      variant="information"
      title={$t('automation.permissions.disabled_title')}
      description={$t('automation.permissions.disabled_description')}
      class="w-full"
    />
  {/if}

  <div class="space-y-3">
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2 font-medium">
        <KeyIcon class="size-5" />
        {$t('automation.api.keys.title')}
      </div>
      {#if $isOrgAdmin}
        <IconButton
          onclick={openCreateKeyModal}
          disabled={automationApi.isLoading || !$hasPublicApiAccess}
          tooltip={$t('automation.api.keys.generate')}
        >
          <PlusIcon size={16} />
        </IconButton>
      {/if}
    </div>
    <p class="ui:text-muted-foreground text-sm">{$t('automation.api.keys.description')}</p>

    {#if $isOrgAdmin}
      {#if apiKeys.length > 0}
        <Table.Root>
          <Table.Header>
            <Table.Row>
              <Table.Head>{$t('automation.keys.table_key')}</Table.Head>
              <Table.Head>{$t('automation.keys.table_status')}</Table.Head>
              <Table.Head>{$t('automation.keys.table_created')}</Table.Head>
              <Table.Head>{$t('automation.keys.table_last_used')}</Table.Head>
              <Table.Head class="w-10"></Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each apiKeys as key (key.id)}
              <Table.Row>
                <Table.Cell>
                  <div>
                    <p class="font-medium">{key.label}</p>
                    <p class="ui:text-muted-foreground text-xs">
                      {getMaskedAutomationSecret(key.secretPrefix)}
                    </p>
                    <div class="mt-1 flex flex-wrap gap-1">
                      {#each getApiKeyAccessBadges(key.scopes) as badge (badge)}
                        <Badge variant="outline">{$t(`automation.api.keys.badges.${badge}`)}</Badge>
                      {/each}
                    </div>
                  </div>
                </Table.Cell>
                <Table.Cell>
                  <Badge variant={key.revokedAt ? 'secondary' : 'default'}>
                    {key.revokedAt ? $t('automation.keys.revoked') : $t('automation.keys.active')}
                  </Badge>
                </Table.Cell>
                <Table.Cell class="ui:text-muted-foreground text-sm">
                  {new Date(key.createdAt).toLocaleDateString()}
                </Table.Cell>
                <Table.Cell class="ui:text-muted-foreground text-sm">
                  {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleDateString() : $t('automation.keys.never_used')}
                </Table.Cell>
                <Table.Cell>
                  {#if !key.revokedAt}
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger class="inline-flex items-center justify-center">
                        <IconButton aria-label="actions">
                          <EllipsisVerticalIcon size={16} />
                        </IconButton>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Content align="end">
                        <DropdownMenu.Item onclick={() => onRotateKey(key.id)}>
                          {$t('automation.keys.rotate')}
                        </DropdownMenu.Item>
                        <DropdownMenu.Item onclick={() => onRevokeKey(key.id)} class="ui:text-destructive">
                          {$t('automation.keys.revoke')}
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Root>
                  {/if}
                </Table.Cell>
              </Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      {:else}
        <Empty
          title={$t('automation.api.keys.empty_title')}
          description={$t('automation.api.keys.empty_description')}
          icon={KeyIcon}
          variant="page"
        >
          {#if $isOrgAdmin}
            <Button onclick={openCreateKeyModal} disabled={automationApi.isLoading || !$hasPublicApiAccess}>
              <PlusIcon size={16} />
              {$t('automation.api.keys.generate')}
            </Button>
          {/if}
        </Empty>
      {/if}
    {/if}
  </div>

  {#if hasActiveApiKey}
    <Field.Set class="gap-3!">
      <Field.Legend class="flex items-center gap-2">
        <CodeIcon class="size-5" />
        {$t('automation.api.setup.title')}
      </Field.Legend>
      <Field.Description>{$t('automation.api.setup.description')}</Field.Description>

      <Tabs.Root bind:value={activeSetupTab} class="w-full">
        <Tabs.List class="inline-flex w-auto">
          <Tabs.Trigger value="curl">{$t('automation.clients.curl')}</Tabs.Trigger>
          <Tabs.Trigger value="javascript">{$t('automation.clients.javascript')}</Tabs.Trigger>
          <Tabs.Trigger value="python">{$t('automation.clients.python')}</Tabs.Trigger>
          <Tabs.Trigger value="go">{$t('automation.clients.go')}</Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="curl" class="mt-4">
          <Code.Overflow>
            <Code.Root code={getPublicApiCurlSnippet(generatedSecret)}>
              <Code.CopyButton />
            </Code.Root>
          </Code.Overflow>
        </Tabs.Content>

        <Tabs.Content value="javascript" class="mt-4">
          <Code.Overflow>
            <Code.Root code={getPublicApiJavaScriptSnippet(generatedSecret)}>
              <Code.CopyButton />
            </Code.Root>
          </Code.Overflow>
        </Tabs.Content>

        <Tabs.Content value="python" class="mt-4">
          <Code.Overflow>
            <Code.Root code={getPublicApiPythonSnippet(generatedSecret)}>
              <Code.CopyButton />
            </Code.Root>
          </Code.Overflow>
        </Tabs.Content>

        <Tabs.Content value="go" class="mt-4">
          <Code.Overflow>
            <Code.Root code={getPublicApiGoSnippet(generatedSecret)}>
              <Code.CopyButton />
            </Code.Root>
          </Code.Overflow>
        </Tabs.Content>
      </Tabs.Root>
    </Field.Set>
  {/if}
</Field.Group>

<Dialog.Root
  bind:open={isCreateKeyModalOpen}
  onOpenChange={(isOpen) => {
    if (!isOpen) {
      resetCreateKeyModal();
    }
  }}
>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{$t('automation.api.keys.modal.title')}</Dialog.Title>
      <Dialog.Description>{$t('automation.api.keys.modal.description')}</Dialog.Description>
    </Dialog.Header>

    <div class="py-2">
      <InputField
        label={$t('automation.api.keys.modal.name_label')}
        placeholder={$t('automation.api.keys.modal.name_placeholder')}
        bind:value={keyLabel}
        errorMessage={automationApi.errors.label}
        onInput={() => automationApi.clearError('label')}
        autoFocus
      />
    </div>

    <Field.Set>
      <Field.Legend variant="label">{$t('automation.api.keys.modal.access_legend')}</Field.Legend>
      <Field.Group class="gap-3">
        <Field.Field orientation="horizontal">
          <Checkbox id="api-key-full-access" bind:checked={scopeSelection.fullAccess} />
          <Field.Content>
            <Field.Label for="api-key-full-access">{$t('automation.api.keys.modal.full_access_label')}</Field.Label>
            <Field.Description>{$t('automation.api.keys.modal.full_access_description')}</Field.Description>
          </Field.Content>
        </Field.Field>

        <Field.Title class="flex items-center gap-2">
          {$t('automation.api.keys.modal.data_legend')}
          <Badge variant="secondary">{$t('automation.tabs.new_badge')}</Badge>
        </Field.Title>
        <Field.Field orientation="horizontal">
          <Checkbox
            id="api-key-data-read"
            checked={scopeSelection.dataRead}
            onCheckedChange={(checked) => onDataReadChange(checked === true)}
          />
          <Field.Content>
            <Field.Label for="api-key-data-read" class="font-mono">data:read</Field.Label>
            <Field.Description>{$t('automation.api.keys.modal.data_read_description')}</Field.Description>
          </Field.Content>
        </Field.Field>
        <Field.Field orientation="horizontal">
          <Checkbox
            id="api-key-data-pii"
            checked={scopeSelection.dataPii}
            onCheckedChange={(checked) => onDataPiiChange(checked === true)}
          />
          <Field.Content>
            <Field.Label for="api-key-data-pii" class="font-mono">data:read:pii</Field.Label>
            <Field.Description>{$t('automation.api.keys.modal.data_pii_description')}</Field.Description>
          </Field.Content>
        </Field.Field>
      </Field.Group>

      {#if scopeSelection.dataPii}
        <Alert.Callout
          variant="warning"
          title={$t('automation.api.keys.modal.data_pii_warning_title')}
          description={$t('automation.api.keys.modal.data_pii_warning')}
        />
      {/if}
      {#if selectedScopes.length === 0}
        <Field.Error>{$t('automation.api.keys.modal.no_scope_error')}</Field.Error>
      {:else}
        <Field.Description>{$t('automation.api.keys.modal.data_not_in_full_access')}</Field.Description>
      {/if}
    </Field.Set>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (isCreateKeyModalOpen = false)}>
        {$t('automation.api.keys.modal.cancel')}
      </Button>
      <Button onclick={onGenerateKey} loading={automationApi.isLoading} disabled={!canCreateKey}>
        {$t('automation.api.keys.modal.save')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<KeySecretDialog
  bind:open={isSecretDialogOpen}
  title={$t('automation.api.keys.reveal_title')}
  secret={generatedSecret}
  docsHref={PUBLIC_API_DOCS_URL}
/>

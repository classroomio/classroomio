<script lang="ts">
  import { browser } from '$app/environment';
  import { PUBLIC_IS_SELFHOSTED } from '$env/static/public';
  import * as Alert from '@cio/ui/base/alert';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as Kbd from '@cio/ui/base/kbd';
  import { Button } from '@cio/ui/base/button';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import PlayIcon from '@lucide/svelte/icons/play';
  import { DATA_QUERY_DASHBOARD_EXAMPLES, DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';
  import { UpgradeBanner } from '$features/ui';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, hasPublicApiAccess, isOrgAdmin } from '$lib/utils/store/org';
  import { DataQueryApi } from '../api/data-query.svelte';
  import QueryEditor from '../components/query-editor.svelte';
  import QueryResults from '../components/query-results.svelte';
  import SchemaBrowser from '../components/schema-browser.svelte';
  import { applySuggestion } from '../utils/data-query-utils';

  const api = new DataQueryApi();

  let query = $state<string>(DATA_QUERY_DASHBOARD_EXAMPLES[0].query);
  let editor = $state<QueryEditor>();
  let schemaFailed = $state(false);

  const orgId = $derived($currentOrg.id);
  const isMac = $derived(browser && /Mac|iPhone|iPad|iPod/.test(navigator.platform));
  const canQuery = $derived($isOrgAdmin === true && $hasPublicApiAccess);
  const upgradeMessageKey = $derived(
    PUBLIC_IS_SELFHOSTED === 'true' ? 'upgrade.enterprise_required' : 'upgrade.public_api_required'
  );

  $effect(() => {
    const id = orgId;
    api.clear();
    schemaFailed = false;
    if (!id || !canQuery) return;

    void api.loadSchema().then(() => {
      if (id === orgId) schemaFailed = !api.schema;
    });
  });

  function run() {
    if (!canQuery || !query.trim() || api.status === 'running') return;
    void api.run(query);
  }

  function useExample(example: string) {
    query = example;
    run();
  }

  function suggest(suggestion: string) {
    if (!api.queryError) return;
    const next = applySuggestion(query, api.queryError, suggestion);
    if (next === null) return;
    query = next;
    run();
  }
</script>

<div class="space-y-3">
  <UpgradeBanner visible={$isOrgAdmin !== null && !$hasPublicApiAccess}>{$t(upgradeMessageKey)}</UpgradeBanner>

  {#if $isOrgAdmin === false}
    <Alert.Callout
      variant="information"
      title={$t('automation.permissions.disabled_title')}
      description={$t('automation.permissions.disabled_description')}
    />
  {:else if $isOrgAdmin}
    <div class="grid min-h-140 gap-4 lg:h-[calc(100vh-16rem)] lg:grid-cols-[260px_minmax(0,1fr)]">
      <SchemaBrowser
        datasets={api.schema?.datasets ?? (canQuery ? null : [])}
        failed={schemaFailed}
        oninsert={(name) => editor?.insert(name)}
      />

      <div class="flex min-h-0 flex-col gap-3">
        <div class="ui:border-border rounded-lg border focus-within:ring-1">
          <div class="ui:border-border flex flex-wrap items-center gap-2 border-b px-2.5 py-2">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                {#snippet child({ props })}
                  <Button {...props} size="sm" variant="outline" disabled={!canQuery}>
                    {$t('automation.data.editor.examples')}
                    <ChevronDownIcon class="size-3.5" />
                  </Button>
                {/snippet}
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="start" class="w-72">
                {#each DATA_QUERY_DASHBOARD_EXAMPLES as example (example.id)}
                  <DropdownMenu.Item onclick={() => useExample(example.query)} class="flex-col items-start gap-0">
                    <span class="text-sm">{$t(`automation.data.examples.${example.id}.title`)}</span>
                    <span class="ui:text-muted-foreground text-xs">
                      {$t(`automation.data.examples.${example.id}.description`)}
                    </span>
                  </DropdownMenu.Item>
                {/each}
              </DropdownMenu.Content>
            </DropdownMenu.Root>

            <span class="ui:text-muted-foreground ml-auto text-xs">
              {$t('automation.data.editor.limits', {
                rows: DATA_QUERY_LIMITS.maxRows.toLocaleString(),
                seconds: DATA_QUERY_LIMITS.statementTimeoutMs / 1000
              })}
            </span>
            <Button
              size="sm"
              onclick={run}
              disabled={!canQuery || !query.trim() || api.status === 'running'}
              testId="data-query-run"
            >
              <PlayIcon class="size-3.5" />
              {$t('automation.data.editor.run')}
              <Kbd.Group class="opacity-80">
                <Kbd.Root>{isMac ? '⌘' : 'Ctrl'}</Kbd.Root>
                <Kbd.Root>↵</Kbd.Root>
              </Kbd.Group>
            </Button>
          </div>

          <QueryEditor bind:this={editor} bind:value={query} datasets={api.schema?.datasets ?? []} onrun={run} />
        </div>

        <QueryResults
          {api}
          onexample={useExample}
          onretry={run}
          onsuggest={suggest}
          ongoto={(offset) => editor?.focusAt(offset)}
        />
      </div>
    </div>
  {/if}
</div>

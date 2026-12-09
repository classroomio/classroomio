<script lang="ts">
  import { DataQueryPage } from '$features/data-query/pages';
  import { DATA_QUERY_DOCS_URL } from '$features/data-query/utils/data-query-utils';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
  import * as Page from '@cio/ui/base/page';
  import { Button } from '@cio/ui/base/button';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import KeyIcon from '@lucide/svelte/icons/key-round';
</script>

<svelte:head><title>{t.get('automation.tabs.data')} - ClassroomIO</title></svelte:head>
<Page.Header>
  <Page.HeaderContent>
    <Page.Title>{$t('automation.tabs.data')}</Page.Title>
    <Page.Subtitle>{$t('automation.data.subtitle')}</Page.Subtitle>
  </Page.HeaderContent>
  <Page.Action>
    <Button variant="outline" href="{$currentOrgPath}/automation/api" testId="automation-data-create-key">
      <KeyIcon size={16} />
      {$t('automation.data.create_key')}
    </Button>
    <Button
      variant="secondary"
      href={DATA_QUERY_DOCS_URL}
      target="_blank"
      rel="noopener noreferrer"
      testId="automation-data-read-docs"
    >
      <ArrowUpRightIcon size={16} />
      {$t('automation.read_docs')}
    </Button>
  </Page.Action>
</Page.Header>
<Page.Body>{#snippet child()}<DataQueryPage />{/snippet}</Page.Body>

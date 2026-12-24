<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as Page from '@cio/ui/base/page';
  import type { TCreateKbPageFromBuiltInTemplate } from '@cio/utils/validation/kb';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi } from '../api';
  import KbPageTemplatePicker from '../components/kb-page-template-picker.svelte';
  import type { KbTemplatePickerItem } from '../utils/types';

  let applyingKey = $state<string | null>(null);

  async function createFromItem(item: KbTemplatePickerItem, spaceId: string | undefined) {
    if (item.source === 'saved') {
      return kbApi.createKbPageFromTemplate(item.id, { spaceId });
    }

    const templateId = item.id as TCreateKbPageFromBuiltInTemplate['templateId'];
    const result = await kbApi.createFromBuiltInTemplate(templateId, { spaceId });

    return result?.rootKbPage ?? null;
  }

  async function handleUse(item: KbTemplatePickerItem) {
    if (!$currentOrg.id) return;

    applyingKey = item.key;
    const spaceId = kbApi.newKbPageSpaceId() ?? undefined;
    const created = await createFromItem(item, spaceId);
    applyingKey = null;

    if (!created) {
      snackbar.error('kb.templates.create_error');
      return;
    }

    snackbar.success('kb.templates.create_success');
    await kbApi.listSidebar();
    await goto(resolve(`${$currentOrgPath}/kb/${created.id}`, {}));
  }

  $effect(() => {
    if ($currentOrg.id) {
      void kbApi.listTemplates();
    }
  });
</script>

<Page.Root class="h-full min-h-0 gap-0 overflow-hidden">
  <Page.Header class="my-0 border-b px-6 py-3">
    <Page.HeaderContent>
      <Page.Title>{$t('kb.templates.page_title')}</Page.Title>
      <Page.Subtitle>{$t('kb.templates.page_subtitle')}</Page.Subtitle>
    </Page.HeaderContent>
  </Page.Header>
  <KbPageTemplatePicker class="min-h-0 flex-1" {applyingKey} onUse={handleUse} />
</Page.Root>

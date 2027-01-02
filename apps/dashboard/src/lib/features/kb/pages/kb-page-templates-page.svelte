<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as Page from '@cio/ui/base/page';
  import type { TCreateKbPageFromBuiltInTemplate } from '@cio/utils/validation/kb';
  import { currentOrg, currentOrgPath, isOrgTeamMember } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi } from '../api';
  import KbPageTemplatePicker from '../components/kb-page-template-picker.svelte';
  import { readKbTemplateDestination, saveKbTemplateDestination } from '../utils/kb-page-template-utils';
  import { KB_PRIVATE_DESTINATION, resolveKbTemplateDestination } from '../utils/kb-space-utils';
  import type { KbTemplatePickerItem } from '../utils/types';

  let applyingKey = $state<string | null>(null);
  let pickedDestination = $state<string | null>(null);

  const writableSpaces = $derived($isOrgTeamMember ? kbApi.spaces : []);
  const destination = $derived.by(() => {
    if (pickedDestination && isOfferedDestination(pickedDestination)) return pickedDestination;

    const lastPicked = $currentOrg.id ? readKbTemplateDestination($currentOrg.id) : null;
    const recentSpaceId = kbApi.recentKbPageSpaceId();

    return resolveKbTemplateDestination({ spaces: writableSpaces, lastPicked, recentSpaceId });
  });

  function isOfferedDestination(value: string) {
    return value === KB_PRIVATE_DESTINATION || writableSpaces.some((space) => space.id === value);
  }

  function pickDestination(value: string) {
    pickedDestination = value;

    if ($currentOrg.id) {
      saveKbTemplateDestination($currentOrg.id, value);
    }
  }

  async function createFromItem(item: KbTemplatePickerItem, spaceId: string | null) {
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
    const spaceId = destination === KB_PRIVATE_DESTINATION ? null : destination;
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
  <KbPageTemplatePicker
    class="min-h-0 flex-1"
    {applyingKey}
    onUse={handleUse}
    {destination}
    destinationSpaces={writableSpaces}
    onDestinationChange={pickDestination}
  />
</Page.Root>

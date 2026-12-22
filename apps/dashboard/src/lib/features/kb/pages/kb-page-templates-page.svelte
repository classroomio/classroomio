<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { TCreateKbPageFromCourseTemplate } from '@cio/utils/validation/kb';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi } from '../api';
  import KbPageTemplatesGallery from '../components/kb-page-templates-gallery.svelte';

  let applyingTemplateId = $state<string | null>(null);

  function kbPageHref(kbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${kbPageId}`, {});
  }

  async function handleUseBuiltIn(templateId: TCreateKbPageFromCourseTemplate['templateId']) {
    if (!$currentOrg.id) {
      return;
    }

    applyingTemplateId = templateId;
    const spaceId = kbApi.newKbPageSpaceId() ?? undefined;
    const result = await kbApi.createFromCourseTemplate(templateId, { spaceId });
    applyingTemplateId = null;

    if (!result?.rootKbPage) {
      snackbar.error('kb.templates.create_error');
      return;
    }

    snackbar.success('kb.templates.create_success');
    await kbApi.listSidebar();
    await goto(kbPageHref(result.rootKbPage.id));
  }

  async function handleUseOrgTemplate(templateKbPageId: string) {
    applyingTemplateId = templateKbPageId;
    const spaceId = kbApi.newKbPageSpaceId() ?? undefined;
    const created = await kbApi.createKbPageFromTemplate(templateKbPageId, { spaceId });
    applyingTemplateId = null;

    if (!created) {
      snackbar.error('kb.templates.create_error');
      return;
    }

    snackbar.success('kb.templates.create_success');
    await kbApi.listSidebar();
    await goto(kbPageHref(created.id));
  }

  $effect(() => {
    if ($currentOrg.id) {
      void kbApi.listTemplates();
    }
  });
</script>

<div class="flex min-h-0 flex-1 flex-col overflow-hidden">
  <div class="border-border border-b px-6 py-6">
    <div class="mx-auto w-full max-w-4xl">
      <h1 class="text-2xl font-semibold">{$t('kb.templates.page_title')}</h1>
      <p class="ui:text-muted-foreground mt-2 text-sm leading-relaxed">
        {$t('kb.templates.page_subtitle')}
      </p>
    </div>
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto px-6 py-6">
    <div class="mx-auto w-full max-w-4xl">
      <KbPageTemplatesGallery
        {applyingTemplateId}
        onUseCourseTemplate={handleUseBuiltIn}
        onUseOrgTemplate={handleUseOrgTemplate}
      />
    </div>
  </div>
</div>

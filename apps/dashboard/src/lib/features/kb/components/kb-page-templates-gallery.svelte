<script lang="ts">
  import { KB_PAGE_COURSE_TEMPLATES } from '@cio/utils/constants/kb-page-course-templates';
  import type { TCreateKbPageFromCourseTemplate } from '@cio/utils/validation/kb';
  import * as Card from '@cio/ui/base/card';
  import { Spinner } from '@cio/ui/base/spinner';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import KbPageTemplateCard from './kb-page-template-card.svelte';
  import { displayKbPageTitle, kbPagePreviewText } from '../utils/kb-page-list-utils';

  interface Props {
    applyingTemplateId: string | null;
    onUseCourseTemplate: (templateId: TCreateKbPageFromCourseTemplate['templateId']) => void;
    onUseOrgTemplate: (templateKbPageId: string) => void;
  }

  let { applyingTemplateId, onUseCourseTemplate, onUseOrgTemplate }: Props = $props();
</script>

<div class="space-y-10">
  <ul class="grid gap-3 sm:grid-cols-2">
    {#each KB_PAGE_COURSE_TEMPLATES as template (template.id)}
      <li>
        <KbPageTemplateCard
          {template}
          loading={applyingTemplateId === template.id}
          onUse={() => onUseCourseTemplate(template.id)}
        />
      </li>
    {/each}
  </ul>

  <section class="space-y-4">
    <div>
      <h2 class="text-base font-semibold">{$t('kb.templates.your_templates_heading')}</h2>
      <p class="ui:text-muted-foreground mt-1 text-sm">
        {$t('kb.templates.your_templates_description')}
      </p>
    </div>

    {#if kbApi.isLoading && kbApi.templates.length === 0}
      <div class="flex justify-center py-8">
        <Spinner />
      </div>
    {:else if kbApi.templates.length === 0}
      <p class="ui:text-muted-foreground text-sm">{$t('kb.templates.your_templates_empty')}</p>
    {:else}
      <ul class="grid gap-3 sm:grid-cols-2">
        {#each kbApi.templates as template (template.id)}
          <li>
            <Card.Root class="ui:hover:border-primary/40 ui:hover:bg-muted/30 h-full transition-colors">
              <Card.Header class="gap-3">
                <Card.Title class="line-clamp-2 text-sm leading-snug">
                  {displayKbPageTitle(template.title)}
                </Card.Title>
                <Card.Description class="line-clamp-3 text-xs">
                  {kbPagePreviewText(template)}
                </Card.Description>
                <Button
                  size="sm"
                  variant="secondary"
                  class="w-full"
                  loading={applyingTemplateId === template.id}
                  onclick={() => onUseOrgTemplate(template.id)}
                >
                  {$t('kb.templates.use_template')}
                </Button>
              </Card.Header>
            </Card.Root>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</div>

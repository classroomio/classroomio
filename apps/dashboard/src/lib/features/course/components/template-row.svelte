<script lang="ts">
  import { goto } from '$app/navigation';
  import { TemplateCard, DEFAULT_COURSE_BANNER_IMAGE } from '@cio/ui';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import UploadIcon from '@lucide/svelte/icons/upload';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { CoachMark } from '@cio/ui/custom/coach-mark';
  import CreateCourseButton from '$features/course/components/create-course-button.svelte';
  import { courseTemplateApi } from '$features/course/api';
  import { templateCardSubtitle, templateTypeBadge } from '$features/course/utils/template-display';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgLimits, currentOrgPath, hasPublicApiAccess, isOrgAdmin } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { isResourceLimitReached } from '@cio/utils/plans';
  import { onMount } from 'svelte';

  const GALLERY_HIDDEN_STORAGE_KEY = 'classroomio_hide_template_gallery';
  const HIDE_GALLERY_COACH_MARK_KEY = 'classroomio:template-gallery-hide-coach-mark-seen';

  const templates = $derived.by(() => {
    const cards = courseTemplateApi.cards;
    if (!cards) return [];

    return [...cards.org, ...cards.global].slice(0, 5);
  });

  const orgIds = $derived(new Set(courseTemplateApi.cards?.org.map((template) => template.id) ?? []));

  function galleryHref(previewId?: string) {
    const params = previewId ? `?preview=${previewId}` : '';
    return `${$currentOrgPath}/courses/templates${params}`;
  }

  let galleryHidden = $state(false);
  let galleryOptionsOpen = $state(false);
  let listedOrgId = '';

  function setGalleryHidden(hidden: boolean) {
    galleryHidden = hidden;

    try {
      localStorage.setItem(GALLERY_HIDDEN_STORAGE_KEY, hidden ? '1' : '0');
    } catch {
      return;
    }
  }

  function onBlankCourse() {
    if (isResourceLimitReached($currentOrgLimits.courses)) {
      openLimitReachedPrompt('courses');

      return;
    }

    goto(`${$currentOrgPath}/courses?create=true`);
  }

  onMount(() => {
    try {
      galleryHidden = localStorage.getItem(GALLERY_HIDDEN_STORAGE_KEY) === '1';
    } catch {
      galleryHidden = false;
    }
  });

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || organizationId === listedOrgId) return;

    listedOrgId = organizationId;
    void courseTemplateApi.list();
  });
</script>

<section class="ui:bg-muted/30 ui:border-border border-b py-4">
  <div class="mx-auto w-full max-w-6xl px-4">
    <div class="flex flex-wrap items-center justify-between gap-3" class:mb-3={!galleryHidden}>
      <h2 class="text-sm font-medium">{$t('course_templates.row.heading')}</h2>
      <div class="ml-auto flex flex-wrap items-center gap-2">
        {#if galleryHidden && $isOrgAdmin}
          <CreateCourseButton variant="default" isResponsive />
        {/if}
        <div class="relative flex items-center">
          <a
            class="ui:bg-secondary ui:text-secondary-foreground ui:hover:bg-secondary/80 inline-flex h-9 items-center rounded-l-md px-3 text-sm font-medium"
            href={galleryHref()}
          >
            {$t('course_templates.row.gallery')}
          </a>
          <DropdownMenu.Root bind:open={galleryOptionsOpen}>
            <DropdownMenu.Trigger
              class="ui:bg-secondary ui:text-secondary-foreground ui:hover:bg-secondary/80 ui:border-border inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-r-md border-l"
              aria-label={$t('course_templates.row.gallery_options')}
            >
              <ChevronDownIcon size={16} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              {#if galleryHidden}
                <DropdownMenu.Item onclick={() => setGalleryHidden(false)}>
                  <EyeIcon size={16} class="mr-2" />
                  {$t('course_templates.row.show_gallery')}
                </DropdownMenu.Item>
              {:else}
                <DropdownMenu.Item onclick={() => setGalleryHidden(true)}>
                  <EyeOffIcon size={16} class="mr-2" />
                  {$t('course_templates.row.hide_gallery')}
                </DropdownMenu.Item>
              {/if}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
          {#if !galleryHidden}
            <CoachMark
              title={$t('course_templates.row.hide_coach.title')}
              description={$t('course_templates.row.hide_coach.description')}
              dismissLabel={$t('course_templates.row.hide_coach.close')}
              actionLabel={$t('course_templates.row.hide_coach.hide')}
              storageKey={HIDE_GALLERY_COACH_MARK_KEY}
              arrowClass="right-3"
              testId="template-gallery-hide-coach-mark"
              onAction={() => (galleryOptionsOpen = true)}
            >
              {#snippet actionIcon()}
                <EyeOffIcon class="size-4" />
              {/snippet}
            </CoachMark>
          {/if}
        </div>
      </div>
    </div>

    {#if !galleryHidden}
      <div class="flex gap-3 overflow-x-auto pb-1">
        {#if $isOrgAdmin}
          <div class="w-44 shrink-0">
            <TemplateCard
              blank
              title={$t('course_templates.row.blank')}
              subtitle={$t('course_templates.row.blank_subtitle')}
              onclick={onBlankCourse}
            />
          </div>
        {/if}

        {#if $isOrgAdmin && $hasPublicApiAccess}
          <div class="w-44 shrink-0">
            <TemplateCard
              blank
              blankIcon={UploadIcon}
              title={$t('migration.entry_point')}
              subtitle={$t('migration.entry_subtitle')}
              onclick={() => goto(`${$currentOrgPath}/courses/import`)}
            />
          </div>
        {/if}

        {#if !courseTemplateApi.cards}
          {#each [0, 1, 2] as index (index)}
            <div class="w-44 shrink-0">
              <TemplateCard loading />
            </div>
          {/each}
        {:else}
          {#each templates as template (template.id)}
            <div class="w-44 shrink-0">
              <TemplateCard
                title={template.title}
                subtitle={templateCardSubtitle(template.lastUsedAt, orgIds.has(template.id), $t)}
                imageUrl={template.bannerImage || DEFAULT_COURSE_BANNER_IMAGE}
                imageAlt={template.title}
                typeBadge={templateTypeBadge(template.type, $t)}
                onclick={() => goto(galleryHref(template.id))}
              />
            </div>
          {/each}
        {/if}
      </div>
    {/if}
  </div>
</section>

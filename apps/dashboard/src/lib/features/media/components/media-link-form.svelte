<script lang="ts">
  import { onDestroy } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import { Button } from '@cio/ui/base/button';
  import { Input } from '@cio/ui/base/input';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import PlayIcon from '@lucide/svelte/icons/play';

  import { addExternalVideosToLesson } from '$features/course/components/lesson/video/video-card-utils';
  import { mediaApi } from '$features/media/api';
  import { ADD_MEDIA_HELP_URLS, MEDIA_UPLOAD_MAX_FILES, parseMediaLinks } from '$features/media/utils';
  import type { AddMediaLinkPreview, AddMediaLinkProvider } from '$features/media/utils';
  import { t } from '$lib/utils/functions/translations';

  import VimeoDomainHint from './vimeo-domain-hint.svelte';

  interface Props {
    provider: AddMediaLinkProvider;
    /** Adds the videos to this lesson as well as the library. */
    lessonId?: string;
    /** Accepts one link only, for a block that holds one video. */
    single?: boolean;
    /** Called once the videos are saved. `isFormOpen` is false when the form was closed during the save. */
    onAdded: (isFormOpen: boolean) => void;
  }

  let { provider, lessonId = '', single = false, onAdded }: Props = $props();

  const PREVIEW_DELAY_MS = 400;
  const STEP_COUNT: Record<AddMediaLinkProvider, number> = { youtube: 3, vimeo: 2, embed: 2 };
  const PROVIDER_DETAILS: Record<
    AddMediaLinkProvider,
    { type: 'youtube' | 'vimeo' | 'generic'; fallbackTitle?: string; host: string; invalidKey: string }
  > = {
    youtube: {
      type: 'youtube',
      fallbackTitle: 'YouTube',
      host: 'youtube.com',
      invalidKey: 'course.navItem.lessons.materials.tabs.video.add_video.invalid_youtube'
    },
    vimeo: {
      type: 'vimeo',
      fallbackTitle: 'Vimeo',
      host: 'vimeo.com',
      invalidKey: 'course.navItem.lessons.materials.tabs.video.add_video.invalid_vimeo'
    },
    embed: {
      type: 'generic',
      host: '',
      invalidKey: 'course.navItem.lessons.materials.tabs.video.add_video.invalid_link'
    }
  };

  const previews = new SvelteMap<string, AddMediaLinkPreview>();
  const customTitles = new SvelteMap<string, string>();

  let rawInput = $state('');
  let errorMessage = $state('');
  let isSubmitting = $state(false);
  let renamingLink = $state<string | null>(null);
  let renameDraft = $state('');
  let isFormOpen = true;
  let previewTimer: ReturnType<typeof setTimeout> | undefined;

  const details = $derived(PROVIDER_DETAILS[provider]);
  const links = $derived(parseMediaLinks(rawInput, provider));
  const previewLinks = $derived(provider === 'embed' ? [] : links.slice(0, MEDIA_UPLOAD_MAX_FILES));
  const steps = $derived(
    Array.from({ length: STEP_COUNT[provider] }, (_, index) =>
      single && index === STEP_COUNT[provider] - 1
        ? $t('media_manager.upload.add_media.links.paste_one')
        : $t(`media_manager.upload.add_media.links.${provider}.step_${index + 1}`)
    )
  );

  onDestroy(() => {
    isFormOpen = false;
    clearTimeout(previewTimer);
  });

  async function fetchMetadata(link: string) {
    if (provider === 'youtube') return mediaApi.getYouTubeMetadata(link);

    return mediaApi.getVimeoMetadata(link);
  }

  async function loadPreview(link: string) {
    previews.set(link, { status: 'loading', title: '', thumbnailUrl: null });

    const metadata = await fetchMetadata(link);
    if (!metadata) {
      previews.set(link, { status: 'missing', title: '', thumbnailUrl: null });
      return;
    }

    previews.set(link, {
      status: 'found',
      title: metadata.title || link,
      thumbnailUrl: metadata.thumbnailUrl ?? null
    });
  }

  function loadNewPreviews() {
    for (const link of previewLinks) {
      if (!previews.has(link)) void loadPreview(link);
    }
  }

  function handleInput() {
    errorMessage = '';
    clearTimeout(previewTimer);

    if (provider === 'embed') return;

    previewTimer = setTimeout(loadNewPreviews, PREVIEW_DELAY_MS);
  }

  function startRename(link: string) {
    renamingLink = link;
    renameDraft = customTitles.get(link) ?? previews.get(link)?.title ?? '';
  }

  function saveRename() {
    if (!renamingLink) return;

    const trimmedTitle = renameDraft.trim();
    if (trimmedTitle) {
      customTitles.set(renamingLink, trimmedTitle);
    } else {
      customTitles.delete(renamingLink);
    }

    renamingLink = null;
  }

  function handleRenameKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveRename();
      return;
    }

    if (event.key === 'Escape') {
      event.stopPropagation();
      renamingLink = null;
    }
  }

  function resetForm() {
    rawInput = '';
    errorMessage = '';
    renamingLink = null;
    previews.clear();
    customTitles.clear();
  }

  async function addVideos(event: SubmitEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    if (links.length === 0) {
      errorMessage = $t(details.invalidKey);
      return;
    }

    if (single && links.length > 1) {
      errorMessage = $t('course.navItem.lessons.materials.tabs.video.add_video.single_link_only');
      return;
    }

    isSubmitting = true;

    try {
      const addedCount = await addExternalVideosToLesson({
        links,
        type: details.type,
        lessonId,
        fallbackTitle: details.fallbackTitle,
        titles: Object.fromEntries(customTitles)
      });

      if (addedCount > 0) {
        resetForm();
        onAdded(isFormOpen);
      }
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : $t('media_manager.upload.errors.generic');
    } finally {
      isSubmitting = false;
    }
  }
</script>

<form class="flex min-h-0 flex-1 flex-col gap-5" onsubmit={addVideos}>
  <div class="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1">
    <ol class="flex flex-col gap-2.5">
      {#each steps as step, index (index)}
        <li class="ui:text-muted-foreground flex items-center gap-3 text-sm">
          <span
            class="ui:bg-foreground ui:text-background flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
            aria-hidden="true"
          >
            {index + 1}
          </span>
          {step}
        </li>
      {/each}
    </ol>

    {#if provider === 'vimeo'}
      <VimeoDomainHint />
    {/if}

    <TextareaField
      label={$t(`media_manager.upload.add_media.links.${provider}.${single ? 'label_single' : 'label'}`)}
      bind:value={rawInput}
      rows={3}
      {errorMessage}
      disabled={isSubmitting}
      oninput={handleInput}
      id="media-link-input-{provider}"
      testId="media-link-input-{provider}"
    />

    {#if previewLinks.length > 0}
      <section class="flex flex-col gap-3" aria-live="polite">
        <h3 class="text-sm font-semibold">{$t('media_manager.upload.add_media.links.preview')}</h3>

        {#each previewLinks as link (link)}
          {@const preview = previews.get(link)}
          <div class="flex flex-col gap-2">
            {#if preview?.status === 'found'}
              <p class="flex items-center gap-1.5 text-sm font-medium text-green-700 dark:text-green-500">
                <CircleCheckIcon class="custom size-4" />
                {$t('media_manager.upload.add_media.links.found')}
              </p>
            {:else if preview?.status === 'missing'}
              <p class="ui:text-destructive text-sm">{$t('media_manager.upload.add_media.links.missing')}</p>
            {/if}

            <div class="flex gap-4 rounded-xl border p-3">
              <div
                class="flex aspect-video w-40 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-900 sm:w-48"
              >
                {#if preview?.status === 'loading' || !preview}
                  <Skeleton class="size-full" />
                {:else if preview.thumbnailUrl}
                  <img src={preview.thumbnailUrl} alt="" class="size-full object-cover" />
                {:else}
                  <PlayIcon class="custom size-6 text-white" />
                {/if}
              </div>

              <div class="flex min-w-0 flex-1 flex-col gap-1">
                {#if preview?.status === 'loading' || !preview}
                  <Skeleton class="h-5 w-3/4" />
                  <Skeleton class="h-4 w-1/2" />
                {:else if renamingLink === link}
                  <Input
                    bind:value={renameDraft}
                    aria-label={$t('media_manager.upload.add_media.links.rename_label')}
                    onkeydown={handleRenameKeydown}
                  />
                  <div class="flex gap-2">
                    <Button size="sm" type="button" onclick={saveRename}>
                      {$t('media_manager.upload.add_media.links.rename_save')}
                    </Button>
                    <Button size="sm" variant="outline" type="button" onclick={() => (renamingLink = null)}>
                      {$t('common.cancel')}
                    </Button>
                  </div>
                {:else}
                  <p class="line-clamp-2 font-semibold break-words">
                    {customTitles.get(link) ?? preview.title ?? link}
                  </p>
                  <p class="ui:text-muted-foreground text-sm">
                    {preview.status === 'found'
                      ? $t('media_manager.upload.add_media.links.fetched', { host: details.host })
                      : link}
                  </p>
                  <Button
                    variant="link"
                    type="button"
                    class="h-auto w-fit p-0 underline"
                    onclick={() => startRename(link)}
                  >
                    {$t('media_manager.upload.add_media.links.rename')}
                  </Button>
                {/if}
              </div>
            </div>
          </div>
        {/each}
      </section>
    {/if}
  </div>

  <div class="flex flex-wrap items-center gap-2">
    <Button type="submit" loading={isSubmitting} testId="media-link-add-{provider}">
      {$t('media_manager.upload.add_media.links.add')}
    </Button>
    <Button variant="outline" href={ADD_MEDIA_HELP_URLS.links} target="_blank" rel="noopener noreferrer">
      <ExternalLinkIcon />
      {$t(`media_manager.upload.add_media.links.${provider}.help`)}
    </Button>
  </div>
</form>

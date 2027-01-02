<script lang="ts">
  import {
    createSlideEmbed,
    parseSlideEmbed,
    SLIDE_PLATFORMS,
    type SlideEmbed,
    type SlidePlatformId
  } from '@cio/utils/functions';
  import CheckIcon from '@lucide/svelte/icons/check';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import { Button } from '../../base/button';
  import { TextareaField } from '../textarea-field';
  import * as SplitPicker from '../split-picker';
  import { DEFAULT_SLIDE_EMBED_PICKER_LABELS } from './default-labels';
  import SlideEmbedFrame from './slide-embed-frame.svelte';
  import SlidePlatformIcon from './slide-platform-icon.svelte';
  import type { SlideEmbedPickerLabels } from './types';

  const DEFAULT_DOCS_BASE_URL = 'https://classroomio.com/help/build-courses/add-slides-and-presentations';

  interface Props {
    labels?: SlideEmbedPickerLabels;
    docsBaseUrl?: string;
    onAdd?: (slide: SlideEmbed) => void;
    hideAddButton?: boolean;
    canAdd?: boolean;
    class?: string;
  }

  let {
    labels = DEFAULT_SLIDE_EMBED_PICKER_LABELS,
    docsBaseUrl = DEFAULT_DOCS_BASE_URL,
    onAdd,
    hideAddButton = false,
    canAdd = $bindable(false),
    class: className = ''
  }: Props = $props();

  let query = $state('');
  let selectedId = $state<SlidePlatformId | null>(SLIDE_PLATFORMS[0].id);
  let rawEmbed = $state('');

  const filteredPlatforms = $derived(
    SLIDE_PLATFORMS.filter((platform) => platform.name.toLowerCase().includes(query.trim().toLowerCase()))
  );

  const parseResult = $derived(rawEmbed.trim() ? parseSlideEmbed(rawEmbed) : null);

  const selectedPlatform = $derived(
    selectedId ? (SLIDE_PLATFORMS.find((platform) => platform.id === selectedId) ?? null) : null
  );

  const detectedPlatform = $derived(
    parseResult?.ok && parseResult.platform !== selectedId
      ? (SLIDE_PLATFORMS.find((platform) => platform.id === parseResult.platform) ?? null)
      : null
  );

  const previewSlide = $derived(parseResult?.ok && !detectedPlatform ? createSlideEmbed(rawEmbed, 'preview') : null);

  const errorMessage = $derived.by(() => {
    if (!parseResult || parseResult.ok) return '';

    return parseResult.reason === 'unsupported' ? labels.unsupportedPlatform : labels.invalidEmbed;
  });

  $effect(() => {
    canAdd = !!previewSlide;
  });

  function selectPlatform(platformId: SlidePlatformId) {
    selectedId = platformId;
    rawEmbed = '';
  }

  function switchToDetectedPlatform() {
    if (detectedPlatform) selectedId = detectedPlatform.id;
  }

  function addEmbed() {
    const slide = createSlideEmbed(rawEmbed);

    if (!slide) return;

    onAdd?.(slide);
    rawEmbed = '';
  }

  export function submit() {
    addEmbed();
  }
</script>

<SplitPicker.Root class={className}>
  {#snippet sidebar()}
    <SplitPicker.Search placeholder={labels.searchPlaceholder} bind:value={query} />

    <SplitPicker.Nav label="Slide platforms">
      {#each filteredPlatforms as platform (platform.id)}
        <SplitPicker.NavItem
          active={platform.id === selectedId}
          label={platform.name}
          onclick={() => selectPlatform(platform.id)}
        >
          {#snippet icon()}
            <SlidePlatformIcon platform={platform.id} class="ui:size-7" />
          {/snippet}
        </SplitPicker.NavItem>
      {/each}
    </SplitPicker.Nav>
  {/snippet}

  <div class="ui:flex ui:min-h-0 ui:min-w-0 ui:flex-1 ui:flex-col ui:gap-4 ui:overflow-auto ui:p-4 ui:sm:p-6">
    {#if !selectedPlatform}
      <div
        class="ui:text-muted-foreground ui:flex ui:flex-1 ui:items-center ui:justify-center ui:text-center ui:text-sm"
      >
        {labels.emptyPrompt}
      </div>
    {:else}
      {@const platformCopy = labels.platforms[selectedPlatform.id]}

      <div class="ui:flex ui:items-center ui:gap-3">
        <SlidePlatformIcon platform={selectedPlatform.id} class="ui:size-10" />
        <div>
          <p class="ui:text-base ui:font-semibold">{selectedPlatform.name}</p>
          <p class="ui:text-muted-foreground ui:text-xs">{platformCopy.hint}</p>
        </div>
      </div>

      <ol class="ui:m-0 ui:flex ui:list-none ui:flex-col ui:gap-2 ui:p-0">
        {#each platformCopy.steps as step, stepIndex (step)}
          <li class="ui:flex ui:gap-2.5 ui:text-sm">
            <span
              class="ui:bg-foreground ui:text-background ui:mt-0.5 ui:flex ui:size-5 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-full ui:text-[11px] ui:font-semibold"
            >
              {stepIndex + 1}
            </span>
            <span class="ui:text-muted-foreground">{step}</span>
          </li>
        {/each}
      </ol>

      <TextareaField
        label={labels.embedCodeLabel}
        placeholder={labels.embedCodePlaceholder}
        {errorMessage}
        bind:value={rawEmbed}
        rows={4}
      />

      {#if detectedPlatform}
        <div
          class="ui:bg-muted ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-2 ui:rounded-md ui:border ui:p-3"
          role="status"
        >
          <p class="ui:m-0 ui:text-sm">
            {labels.platformMismatch
              .replace('{detected}', detectedPlatform.name)
              .replace('{selected}', selectedPlatform.name)}
          </p>
          <Button type="button" size="sm" onclick={switchToDetectedPlatform}>
            {labels.previewInPlatform.replace('{platform}', detectedPlatform.name)}
          </Button>
        </div>
      {/if}

      <div class="ui:flex ui:flex-wrap ui:items-center ui:gap-2">
        {#if !hideAddButton}
          <Button type="button" disabled={!previewSlide} onclick={addEmbed}>{labels.addEmbed}</Button>
        {/if}
        <Button
          variant="outline"
          size="sm"
          href="{docsBaseUrl}#{selectedPlatform.docsHash}"
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLinkIcon class="ui:size-4" aria-hidden="true" />
          {labels.howToEmbed}
          {selectedPlatform.name}
        </Button>
      </div>

      <div>
        <p class="ui:mb-2 ui:text-sm ui:font-medium">{labels.previewLabel}</p>
        {#if previewSlide}
          <div class="ui:flex ui:flex-col ui:gap-2">
            <p class="ui:text-green-600 ui:flex ui:items-center ui:gap-1.5 ui:text-xs ui:font-semibold">
              <CheckIcon class="ui:size-3.5" aria-hidden="true" />
              {labels.embedReady}
            </p>
            <SlideEmbedFrame src={previewSlide.src} title={selectedPlatform.name} />
          </div>
        {:else}
          <div
            class="ui:bg-muted ui:text-muted-foreground ui:flex ui:aspect-video ui:items-center ui:justify-center ui:rounded-md ui:border ui:border-dashed ui:text-sm"
          >
            {labels.embedCodePlaceholder}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</SplitPicker.Root>

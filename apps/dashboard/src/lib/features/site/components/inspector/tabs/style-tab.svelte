<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import {
    SITE_SECTION_ANIMATIONS,
    SITE_SECTION_BACKGROUNDS,
    SITE_SECTION_COLUMNS_MAX,
    SITE_SECTION_DECORATIONS,
    SITE_SECTION_SPACING,
    SITE_SECTION_WIDTHS,
    type TSiteBlock,
    type TSiteImage,
    type TSiteSection,
    type TSiteSectionStyle
  } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import ImagePicker from '../image-picker.svelte';
  import {
    SECTION_LAYOUT_PRESETS,
    formatLayoutRatio,
    hasBreakpointOverride,
    resolveResponsiveValue,
    toEqualTracks
  } from '../inspector-utils';
  import SegmentedControl from '../controls/segmented-control.svelte';
  import SelectControl from '../controls/select-control.svelte';
  import BlockFields from './block-fields.svelte';
  import BreakpointField from './breakpoint-field.svelte';

  interface Props {
    node: TSiteBlock | TSiteSection;
  }

  const DEFAULT_VALUE = '__default';
  const IMAGE_BACKGROUND = 'image';
  const DEFAULT_OVERLAY = 0.4;
  const COLUMN_COUNTS = Array.from({ length: SITE_SECTION_COLUMNS_MAX }, (_, index) => index + 1);

  let { node }: Props = $props();

  const session = getSiteEditorContext();

  let isImageBackgroundPending = $state(false);

  const store = $derived(session.store!);
  const breakpoint = $derived(store.breakpoint);
  const section = $derived(node.kind === 'section' ? node : null);
  const block = $derived(node.kind === 'block' ? node : null);
  const style = $derived(node.style as Partial<TSiteSectionStyle> | undefined);
  const background = $derived(style?.background);
  const backgroundImage = $derived(typeof background === 'object' ? background : null);
  const isImageBackground = $derived(isImageBackgroundPending || backgroundImage !== null);
  const paddingY = $derived(resolveResponsiveValue(style?.paddingY, breakpoint) ?? 'none');
  const columnCount = $derived(section?.columns.length ?? 1);
  const layout = $derived(resolveResponsiveValue(section?.layout, breakpoint) ?? toEqualTracks(columnCount));
  const presets = $derived(SECTION_LAYOUT_PRESETS[columnCount] ?? []);

  const backgroundOptions = $derived([
    ...(block ? [{ value: DEFAULT_VALUE, label: $t('site.inspector.style.inherit') }] : []),
    ...SITE_SECTION_BACKGROUNDS.map((value) => ({ value, label: $t(`site.inspector.style.background.${value}`) })),
    ...(section ? [{ value: IMAGE_BACKGROUND, label: $t('site.inspector.style.background.image') }] : [])
  ]);
  const spacingOptions = $derived(
    SITE_SECTION_SPACING.map((value) => ({ value, label: $t(`site.inspector.style.spacing.${value}`) }))
  );
  const widthOptions = $derived([
    ...(block ? [{ value: DEFAULT_VALUE, label: $t('site.inspector.style.inherit') }] : []),
    ...SITE_SECTION_WIDTHS.map((value) => ({ value, label: $t(`site.inspector.style.width.${value}`) }))
  ]);
  const animationOptions = $derived([
    ...(block ? [{ value: DEFAULT_VALUE, label: $t('site.inspector.style.inherit') }] : []),
    ...SITE_SECTION_ANIMATIONS.map((value) => ({ value, label: $t(`site.inspector.style.animation.${value}`) }))
  ]);
  const decorationOptions = $derived(
    SITE_SECTION_DECORATIONS.map((value) => ({ value, label: $t(`site.inspector.style.decoration.${value}`) }))
  );
  const columnOptions = $derived(COLUMN_COUNTS.map((count) => ({ value: String(count), label: String(count) })));

  function setStyle(key: 'background' | 'width' | 'animation' | 'decoration', value: string) {
    store.setStyle(node.id, key, value === DEFAULT_VALUE ? undefined : value, 'desktop');
  }

  function handleBackgroundChange(value: string) {
    if (value === IMAGE_BACKGROUND) {
      isImageBackgroundPending = true;

      return;
    }

    isImageBackgroundPending = false;
    setStyle('background', value);
  }

  function handleBackgroundImageChange(image: TSiteImage | undefined) {
    if (!image) {
      isImageBackgroundPending = false;
      store.setStyle(node.id, 'background', 'none', 'desktop');

      return;
    }

    const overlay = backgroundImage?.overlay ?? DEFAULT_OVERLAY;

    isImageBackgroundPending = false;
    store.setStyle(node.id, 'background', { image, overlay }, 'desktop');
  }

  function handleOverlayInput(percent: number) {
    if (!backgroundImage) return;

    store.setStyle(node.id, 'background', { image: backgroundImage.image, overlay: percent / 100 }, 'desktop');
  }
</script>

<div class="flex flex-col gap-4">
  {#if block}
    <BlockFields {block} group="style" />
  {/if}

  <div class="ui:bg-muted ui:text-muted-foreground flex items-center justify-between rounded-md px-3 py-2 text-xs">
    <span>{$t('site.inspector.breakpoint.editing')}</span>
    <span class="ui:text-foreground font-medium">{$t(`site.inspector.breakpoint.${breakpoint}`)}</span>
  </div>

  {#if section}
    <Field.Field>
      <Field.Label>{$t('site.inspector.style.columns')}</Field.Label>
      <SegmentedControl
        value={String(columnCount)}
        options={columnOptions}
        ariaLabel={$t('site.inspector.style.columns')}
        onchange={(count) => store.setColumnCount(section.id, Number(count))}
      />
    </Field.Field>

    {#if columnCount > 1}
      <BreakpointField
        label={$t('site.inspector.style.column_layout')}
        {breakpoint}
        isOverridden={hasBreakpointOverride(section.layout, breakpoint)}
        onreset={() => store.setStyle(section.id, 'layout', undefined, breakpoint)}
      >
        <div class="flex flex-wrap gap-2" role="group" aria-label={$t('site.inspector.style.column_layout')}>
          {#each presets as preset (preset)}
            <button
              type="button"
              class="flex h-9 w-20 items-stretch gap-0.5 rounded-md border p-1 {preset === layout
                ? 'ui:border-primary ui:bg-primary/10'
                : 'ui:hover:bg-muted'}"
              title={formatLayoutRatio(preset)}
              aria-label={formatLayoutRatio(preset)}
              aria-pressed={preset === layout}
              onclick={() => store.setStyle(section.id, 'layout', preset, breakpoint)}
            >
              {#each preset.split(' ') as track, index (index)}
                <span class="ui:bg-muted-foreground/40 rounded-sm" style:flex-grow={track.replace('fr', '')}></span>
              {/each}
            </button>
          {/each}
        </div>
      </BreakpointField>
    {/if}
  {/if}

  <Field.Field>
    <Field.Label>{$t('site.inspector.style.background_label')}</Field.Label>
    <SelectControl
      value={isImageBackground ? IMAGE_BACKGROUND : typeof background === 'string' ? background : DEFAULT_VALUE}
      options={backgroundOptions}
      ariaLabel={$t('site.inspector.style.background_label')}
      onchange={handleBackgroundChange}
    />
  </Field.Field>

  {#if section && isImageBackground}
    <ImagePicker value={backgroundImage?.image} onchange={handleBackgroundImageChange} />

    {#if backgroundImage}
      <Field.Field>
        <Field.Label>
          {$t('site.inspector.style.overlay', { percent: Math.round(backgroundImage.overlay * 100) })}
        </Field.Label>
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          class="ui:accent-primary w-full"
          aria-label={$t('site.inspector.style.overlay_label')}
          value={Math.round(backgroundImage.overlay * 100)}
          oninput={(event) => handleOverlayInput(Number(event.currentTarget.value))}
        />
      </Field.Field>
    {/if}
  {/if}

  <BreakpointField
    label={$t('site.inspector.style.padding')}
    {breakpoint}
    isOverridden={hasBreakpointOverride(style?.paddingY, breakpoint)}
    onreset={() => store.setStyle(node.id, 'paddingY', undefined, breakpoint)}
  >
    <SelectControl
      value={paddingY}
      options={spacingOptions}
      ariaLabel={$t('site.inspector.style.padding')}
      onchange={(value) => store.setStyle(node.id, 'paddingY', value, breakpoint)}
    />
  </BreakpointField>

  <Field.Field>
    <Field.Label>{$t('site.inspector.style.width_label')}</Field.Label>
    <SelectControl
      value={style?.width ?? (block ? DEFAULT_VALUE : '')}
      options={widthOptions}
      ariaLabel={$t('site.inspector.style.width_label')}
      onchange={(value) => setStyle('width', value)}
    />
  </Field.Field>

  <Field.Field>
    <Field.Label>{$t('site.inspector.style.animation_label')}</Field.Label>
    <SelectControl
      value={style?.animation ?? (block ? DEFAULT_VALUE : 'none')}
      options={animationOptions}
      ariaLabel={$t('site.inspector.style.animation_label')}
      onchange={(value) => setStyle('animation', value)}
    />
  </Field.Field>

  {#if section}
    <Field.Field>
      <Field.Label>{$t('site.inspector.style.decoration_label')}</Field.Label>
      <SelectControl
        value={style?.decoration ?? 'none'}
        options={decorationOptions}
        ariaLabel={$t('site.inspector.style.decoration_label')}
        onchange={(value) => setStyle('decoration', value)}
      />
    </Field.Field>
  {/if}
</div>

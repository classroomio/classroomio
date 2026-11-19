<script lang="ts">
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';
  import { resolveSiteThemeVars, siteThemeStyle } from '@cio/ui/custom/site-builder';
  import {
    SITE_MONO_FONT_FAMILIES,
    SITE_RADIUS_SCALE,
    SITE_SPACING_SCALE,
    SITE_TEXT_FONT_FAMILIES,
    SITE_THEME_COLOR_TOKENS,
    SITE_THEME_PRESETS,
    type TSiteThemePreset,
    type TSiteThemeTokenName
  } from '@cio/utils/validation/site';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import ColorTokenField from './theme/color-token-field.svelte';
  import FontTokenField from './theme/font-token-field.svelte';
  import ScaleTokenField from './theme/scale-token-field.svelte';
  import ThemePresetCard from './theme/theme-preset-card.svelte';
  import {
    applyThemePreset,
    clearThemeOverrides,
    countOverrides,
    getFontFamilyName,
    getScaleStepForToken,
    getThemeBase,
    requiresPaidPlan,
    setCustomBase,
    setThemeOverride,
    type SiteThemePresetChoice
  } from './theme/theme-utils';

  const session = getSiteEditorContext();

  const COLOR_LABEL_KEYS: Record<(typeof SITE_THEME_COLOR_TOKENS)[number], string> = {
    '--landing-accent': 'accent',
    '--landing-accent-fg': 'accent_fg',
    '--landing-bg': 'bg',
    '--landing-bg-section': 'bg_section',
    '--landing-card': 'card',
    '--landing-fg': 'fg',
    '--landing-fg-muted': 'fg_muted',
    '--landing-border': 'border',
    '--landing-button-primary-bg': 'button_primary_bg',
    '--landing-button-primary-fg': 'button_primary_fg',
    '--landing-dark-bg': 'dark_bg',
    '--landing-dark-fg': 'dark_fg'
  };

  const COLOR_TOKEN_ORDER: ReadonlyArray<(typeof SITE_THEME_COLOR_TOKENS)[number]> = [
    '--landing-accent',
    '--landing-accent-fg',
    '--landing-bg',
    '--landing-bg-section',
    '--landing-card',
    '--landing-fg',
    '--landing-fg-muted',
    '--landing-border',
    '--landing-button-primary-bg',
    '--landing-button-primary-fg',
    '--landing-dark-bg',
    '--landing-dark-fg'
  ];

  const presetChoices: readonly SiteThemePresetChoice[] = [...SITE_THEME_PRESETS, 'custom'];

  const theme = $derived(session.theme);
  const overrides = $derived<Record<string, string | undefined>>(theme.overrides ?? {});
  const overrideCount = $derived(countOverrides(theme));
  const baseDefaults = $derived(resolveSiteThemeVars({ preset: theme.preset, base: theme.base, overrides: {} }));
  const radiusOptions = $derived(
    SITE_RADIUS_SCALE.map((step) => ({ value: step, label: $t(`site.theme.radius.options.${step}`) }))
  );
  const spacingOptions = $derived(
    SITE_SPACING_SCALE.map((step) => ({ value: step, label: $t(`site.theme.spacing.options.${step}`) }))
  );
  const statusKey = $derived(`site.theme.status.${session.themeStatus}`);

  function canUsePaidFeatures(): boolean {
    if (session.isPaid) return true;

    snackbar.info('site.theme.upgrade_required', 'site-theme-upgrade');

    return false;
  }

  function presetThemeStyle(choice: SiteThemePresetChoice): string {
    if (choice === 'custom')
      return siteThemeStyle(
        theme.preset === 'custom' ? theme : { preset: 'custom', base: getThemeBase(theme), overrides: {} }
      );

    return siteThemeStyle({ preset: choice, overrides: {} });
  }

  function selectPreset(choice: SiteThemePresetChoice) {
    if (choice === theme.preset) return;

    if (!session.isPaid && requiresPaidPlan(choice)) {
      snackbar.info('site.theme.upgrade_required', 'site-theme-upgrade');

      return;
    }

    session.updateTheme(applyThemePreset(theme, choice));
  }

  function selectBase(base: string) {
    if (!base || !canUsePaidFeatures()) return;

    session.updateTheme(setCustomBase(theme, base as TSiteThemePreset));
  }

  function setToken(token: TSiteThemeTokenName, value: string | undefined): boolean {
    if (!canUsePaidFeatures()) return false;

    session.updateTheme(setThemeOverride(theme, token, value));

    return true;
  }

  function resetAllOverrides() {
    if (!canUsePaidFeatures()) return;

    session.updateTheme(clearThemeOverrides(theme));
  }
</script>

<div class="flex flex-col gap-4 p-3">
  <div class="flex items-center justify-between gap-2">
    <h2 class="text-sm font-semibold">{$t('site.theme.heading')}</h2>
    <span
      class={['text-xs', session.themeStatus === 'error' ? 'ui:text-destructive' : 'ui:text-muted-foreground']}
      role="status"
    >
      {$t(statusKey)}
    </span>
  </div>

  <Field.Group>
    <Field.Set>
      <Field.Legend>{$t('site.theme.presets.legend')}</Field.Legend>
      <Field.Description>{$t('site.theme.presets.description')}</Field.Description>

      <div class="grid grid-cols-2 gap-2">
        {#each presetChoices as choice (choice)}
          <ThemePresetCard
            name={$t(`site.theme.presets.names.${choice}`)}
            themeStyle={presetThemeStyle(choice)}
            selected={theme.preset === choice}
            locked={!session.isPaid && requiresPaidPlan(choice)}
            isCustom={choice === 'custom'}
            onselect={() => selectPreset(choice)}
          />
        {/each}
      </div>

      {#if theme.preset === 'custom'}
        <Field.Field>
          <Field.Label>{$t('site.theme.base.label')}</Field.Label>
          <Select.Root type="single" value={getThemeBase(theme)} onValueChange={selectBase}>
            <Select.Trigger class="w-full max-w-none" aria-label={$t('site.theme.base.label')}>
              {$t(`site.theme.presets.names.${getThemeBase(theme)}`)}
            </Select.Trigger>
            <Select.Content>
              {#each SITE_THEME_PRESETS as base (base)}
                <Select.Item value={base}>{$t(`site.theme.presets.names.${base}`)}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
          <Field.Description>{$t('site.theme.base.description')}</Field.Description>
        </Field.Field>
      {/if}
    </Field.Set>

    <Field.Separator />

    <Field.Set>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <Field.Legend class="mb-0">{$t('site.theme.global_style.legend')}</Field.Legend>

        {#if overrideCount > 0}
          <div class="flex items-center gap-2">
            <Badge variant="secondary">{$t('site.theme.global_style.overrides_count', { count: overrideCount })}</Badge>
            <Button variant="outline" size="xs" onclick={resetAllOverrides}>
              {$t('site.theme.reset_all')}
            </Button>
          </div>
        {:else}
          <Badge variant="outline">{$t('site.theme.global_style.defaults')}</Badge>
        {/if}
      </div>

      {#if !session.isPaid}
        <div
          class="ui:bg-muted ui:text-muted-foreground flex items-center justify-between gap-2 rounded-md p-2 text-xs"
        >
          <span>{$t('site.theme.global_style.locked')}</span>
          <Button variant="outline" size="xs" onclick={openUpgradeModal}>{$t('site.theme.upgrade')}</Button>
        </div>
      {/if}

      <Field.Description>{$t('site.theme.global_style.description')}</Field.Description>
    </Field.Set>

    <Field.Set>
      <Field.Legend variant="label">{$t('site.theme.colors.legend')}</Field.Legend>

      <Field.Group>
        {#each COLOR_TOKEN_ORDER as token (token)}
          <ColorTokenField
            label={$t(`site.theme.colors.tokens.${COLOR_LABEL_KEYS[token]}`)}
            value={overrides[token]}
            fallback={baseDefaults[token]}
            onchange={(value) => setToken(token, value)}
          />
        {/each}
      </Field.Group>
    </Field.Set>

    <Field.Separator />

    <Field.Set>
      <Field.Legend variant="label">{$t('site.theme.fonts.legend')}</Field.Legend>

      <Field.Group>
        <FontTokenField
          label={$t('site.theme.fonts.heading')}
          options={SITE_TEXT_FONT_FAMILIES}
          value={overrides['--landing-font-heading']}
          defaultFamily={getFontFamilyName(baseDefaults['--landing-font-heading'])}
          onchange={(value) => setToken('--landing-font-heading', value)}
        />
        <FontTokenField
          label={$t('site.theme.fonts.body')}
          options={SITE_TEXT_FONT_FAMILIES}
          value={overrides['--landing-font-body']}
          defaultFamily={getFontFamilyName(baseDefaults['--landing-font-body'])}
          onchange={(value) => setToken('--landing-font-body', value)}
        />
        <FontTokenField
          label={$t('site.theme.fonts.mono')}
          options={SITE_MONO_FONT_FAMILIES}
          value={overrides['--landing-mono-family']}
          defaultFamily={getFontFamilyName(baseDefaults['--landing-mono-family'])}
          onchange={(value) => setToken('--landing-mono-family', value)}
        />
      </Field.Group>
    </Field.Set>

    <Field.Separator />

    <Field.Set>
      <Field.Legend variant="label">{$t('site.theme.shape.legend')}</Field.Legend>

      <Field.Group>
        <ScaleTokenField
          label={$t('site.theme.shape.card_radius')}
          options={radiusOptions}
          value={overrides['--landing-radius-card']}
          defaultValue={getScaleStepForToken('--landing-radius-card', baseDefaults['--landing-radius-card'])}
          onchange={(value) => setToken('--landing-radius-card', value)}
        />
        <ScaleTokenField
          label={$t('site.theme.shape.pill_radius')}
          options={radiusOptions}
          value={overrides['--landing-radius-pill']}
          defaultValue={getScaleStepForToken('--landing-radius-pill', baseDefaults['--landing-radius-pill'])}
          onchange={(value) => setToken('--landing-radius-pill', value)}
        />
      </Field.Group>
    </Field.Set>

    <Field.Separator />

    <Field.Set>
      <Field.Legend variant="label">{$t('site.theme.spacing.legend')}</Field.Legend>

      <ScaleTokenField
        label={$t('site.theme.spacing.section')}
        options={spacingOptions}
        value={overrides['--landing-section-space']}
        defaultValue={getScaleStepForToken('--landing-section-space', baseDefaults['--landing-section-space'])}
        onchange={(value) => setToken('--landing-section-space', value)}
      />
    </Field.Set>
  </Field.Group>
</div>

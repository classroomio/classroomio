<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { InputField } from '@cio/ui/custom/input-field';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { SITE_BUTTON_VARIANTS, type TSiteButton } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { createNodeId } from '../../../utils/document-commands';
  import LinkPicker from '../link-picker.svelte';
  import SelectControl from '../controls/select-control.svelte';

  interface Props {
    value?: TSiteButton;
    onchange: (button: TSiteButton | undefined) => void;
    onremove?: () => void;
    optional?: boolean;
  }

  let { value, onchange, onremove, optional = false }: Props = $props();

  const uid = $props.id();
  const variantOptions = $derived(
    SITE_BUTTON_VARIANTS.map((variant) => ({ value: variant, label: $t(`site.inspector.button.variant.${variant}`) }))
  );
  const isLabelMissing = $derived(!!value && !value.label.trim());

  function createButton() {
    onchange({
      id: createNodeId(),
      label: t.get('site.inspector.button.default_label'),
      link: { kind: 'page', value: '' },
      variant: 'primary'
    });
  }

  function updateLabel(label: string) {
    if (!value || !label.trim()) return;

    onchange({ ...value, label });
  }
</script>

{#if !value}
  {#if optional}
    <Button variant="outline" size="sm" class="w-fit" onclick={createButton}>
      <PlusIcon />
      {$t('site.inspector.button.add')}
    </Button>
  {/if}
{:else}
  <div class="flex flex-col gap-3">
    <InputField
      name={`button-label-${uid}`}
      label={$t('site.inspector.button.label')}
      value={value.label}
      errorMessage={isLabelMissing ? $t('site.inspector.button.label_required') : ''}
      onInput={(event) => updateLabel((event.currentTarget as HTMLInputElement).value)}
    />

    <LinkPicker
      label={$t('site.inspector.button.link')}
      value={value.link}
      clearable={false}
      onchange={(link) => link && onchange({ ...value, link })}
    />

    <Field.Field>
      <Field.Label>{$t('site.inspector.button.variant_label')}</Field.Label>
      <SelectControl
        value={value.variant}
        options={variantOptions}
        ariaLabel={$t('site.inspector.button.variant_label')}
        onchange={(variant) => onchange({ ...value, variant: variant as TSiteButton['variant'] })}
      />
    </Field.Field>

    {#if onremove || optional}
      <Button variant="outline" size="sm" class="w-fit" onclick={onremove ?? (() => onchange(undefined))}>
        <Trash2Icon />
        {$t('site.inspector.button.remove')}
      </Button>
    {/if}
  </div>
{/if}

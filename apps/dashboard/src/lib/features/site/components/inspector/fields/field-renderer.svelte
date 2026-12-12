<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import { Switch } from '@cio/ui/base/switch';
  import { InputField } from '@cio/ui/custom/input-field';
  import { NumberField } from '@cio/ui/custom/number-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { CheckboxField } from '@cio/ui/custom/checkbox-field';
  import type { SiteFieldDescriptor } from '@cio/ui/custom/site-builder';
  import type { TSiteButton, TSiteImage, TSiteLink } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { toSiteBlockTranslationKey } from '../../../utils/labels';
  import ImagePicker from '../image-picker.svelte';
  import LinkPicker from '../link-picker.svelte';
  import { getByPath } from '../inspector-utils';
  import SegmentedControl from '../controls/segmented-control.svelte';
  import SelectControl from '../controls/select-control.svelte';
  import ButtonEditor from './button-editor.svelte';
  import ButtonsField from './buttons-field.svelte';
  import CourseField from './course-field.svelte';
  import CourseQueryField from './course-query-field.svelte';
  import IconField from './icon-field.svelte';
  import PostQueryField from './post-query-field.svelte';
  import RepeaterField from './repeater-field.svelte';
  import RichTextField from './rich-text-field.svelte';
  import StringListField from './string-list-field.svelte';

  interface Props {
    field: SiteFieldDescriptor;
    scope: unknown;
    basePath?: string;
    blockId: string;
    write: (path: string, value: unknown) => void;
  }

  let { field, scope, basePath = '', blockId, write }: Props = $props();

  const path = $derived(basePath ? `${basePath}.${field.key}` : field.key);
  const fieldId = $derived(`site-${blockId}-${path}`);
  const value = $derived(getByPath(scope, field.key));
  const label = $derived($t(toSiteBlockTranslationKey(field.label)));
  const options = $derived(
    (field.options ?? []).map((option) => ({
      value: String(option.value),
      label: $t(toSiteBlockTranslationKey(option.label))
    }))
  );
  const selectedValues = $derived(Array.isArray(value) ? (value as (string | number)[]) : []);

  function writeOption(optionValue: string) {
    const match = field.options?.find((option) => String(option.value) === optionValue);

    write(path, match?.value ?? optionValue);
  }

  function toggleOption(optionValue: string | number) {
    const next = (field.options ?? [])
      .map((option) => option.value)
      .filter((candidate) =>
        candidate === optionValue ? !selectedValues.includes(candidate) : selectedValues.includes(candidate)
      );

    write(path, next);
  }
</script>

{#if field.control === 'text'}
  <InputField
    name={fieldId}
    {label}
    value={typeof value === 'string' ? value : ''}
    onInput={(event) => write(path, (event.currentTarget as HTMLInputElement).value)}
  />
{:else if field.control === 'textarea'}
  <TextareaField
    name={fieldId}
    {label}
    rows={3}
    value={typeof value === 'string' ? value : ''}
    oninput={(event) => write(path, (event.currentTarget as HTMLTextAreaElement).value)}
  />
{:else if field.control === 'rich-text'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <RichTextField value={typeof value === 'string' ? value : ''} onchange={(html) => write(path, html)} />
  </Field.Field>
{:else if field.control === 'image'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <ImagePicker value={value as TSiteImage | undefined} onchange={(image) => write(path, image)} />
  </Field.Field>
{:else if field.control === 'link'}
  <LinkPicker {label} value={value as TSiteLink | undefined} onchange={(link) => write(path, link)} />
{:else if field.control === 'icon'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <IconField value={typeof value === 'string' ? value : undefined} onchange={(icon) => write(path, icon)} />
  </Field.Field>
{:else if field.control === 'select'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <SelectControl
      value={value === undefined ? '' : String(value)}
      {options}
      ariaLabel={label}
      onchange={writeOption}
    />
  </Field.Field>
{:else if field.control === 'segmented'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <SegmentedControl
      value={value === undefined ? '' : String(value)}
      {options}
      ariaLabel={label}
      onchange={writeOption}
    />
  </Field.Field>
{:else if field.control === 'multi-select'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <div class="grid grid-cols-2 gap-1">
      {#each field.options ?? [] as option, index (option.value)}
        <CheckboxField
          name={`${fieldId}-${option.value}`}
          label={options[index]?.label}
          checked={selectedValues.includes(option.value)}
          onclick={() => toggleOption(option.value)}
        />
      {/each}
    </div>
  </Field.Field>
{:else if field.control === 'toggle'}
  <Field.Field orientation="horizontal">
    <Field.Label for={fieldId}>{label}</Field.Label>
    <Switch id={fieldId} checked={value === true} onCheckedChange={(checked) => write(path, checked)} />
  </Field.Field>
{:else if field.control === 'number'}
  <NumberField
    name={fieldId}
    {label}
    integer
    min={field.min}
    max={field.max}
    value={typeof value === 'number' ? value : null}
    onValueChange={(next) => write(path, next)}
  />
{:else if field.control === 'string-list'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <StringListField
      id={fieldId}
      value={Array.isArray(value) ? (value as string[]) : []}
      maxItems={field.maxItems}
      onchange={(items) => write(path, items)}
    />
  </Field.Field>
{:else if field.control === 'button'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <ButtonEditor value={value as TSiteButton | undefined} onchange={(button) => write(path, button)} optional />
  </Field.Field>
{:else if field.control === 'buttons'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <ButtonsField
      value={Array.isArray(value) ? (value as TSiteButton[]) : []}
      maxItems={field.maxItems}
      onchange={(buttons) => write(path, buttons)}
    />
  </Field.Field>
{:else if field.control === 'repeater'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <RepeaterField {field} {blockId} {path} {value} {write} />
  </Field.Field>
{:else if field.control === 'course'}
  <Field.Field>
    <Field.Label>{label}</Field.Label>
    <CourseField value={typeof value === 'string' ? value : ''} onchange={(slug) => write(path, slug)} />
  </Field.Field>
{:else if field.control === 'course-query'}
  <CourseQueryField {blockId} {path} {value} {write} />
{:else if field.control === 'post-query'}
  <PostQueryField {blockId} {path} {value} {write} />
{/if}
